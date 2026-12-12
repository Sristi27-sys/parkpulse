import type {
  AuthResponse,
  CreateReservation,
  Garage,
  GarageSummary,
  HourlyOccupancy,
  Level,
  LoginRequest,
  ProblemDetail,
  RegisterRequest,
  Reservation,
  SimulatorSettings,
  Space,
  SpaceStatus,
  SpaceUpdate,
  StatusCounts,
  User,
} from '../api/types';
import { validateRegistration } from '../auth/validation';
import { validateReservation } from '../reservations/validation';
import { demoHourly } from './demoAnalytics';
import { nextAction, RESERVED_CAR_MIN_DRIVE_MS, type Random } from './demoSimulator';
import seedJson from './seed.json';
import { garageHour } from './time';

export interface DemoSeed {
  garages: Garage[];
  levels: Level[];
  spaces: Omit<Space, 'statusChangedAt'>[];
}

export type DemoResult<T> = { data: T } | { error: { status: number; data: ProblemDetail } };

export type SpaceListener = (levelId: number, update: SpaceUpdate) => void;
export type SummaryListener = (summary: GarageSummary) => void;

const TICK_MS = 250;
const DEMO_TOKEN_TTL_MS = 12 * 60 * 60_000;
const SUMMARY_THROTTLE_MS = 1_000;

/**
 * Stands in for the API when it is asleep: the same endpoints, the same rules (only FREE spaces
 * can be reserved, a reserved space only takes its reserved car, reservations expire) and the
 * same event shape as /topic/levels/{id}/spaces. Everything lives in memory.
 */
export class DemoBackend {
  private readonly garageList: Garage[];
  private readonly levelList: Level[];
  private readonly spaces = new Map<number, Space>();
  private reservations: Reservation[] = [];
  private nextReservationId = 1;
  /** Demo accounts live in memory only, so they are gone after a reload (and so are their tokens). */
  private readonly users = new Map<number, { user: User; password: string }>();
  private readonly tokens = new Map<string, number>();
  /** Reservation id to the account that made it (guest reservations have none). */
  private readonly owners = new Map<number, number>();
  private nextUserId = 1;
  private settings: SimulatorSettings = { enabled: true, eventsPerSecond: 2 };
  private owed = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly spaceListeners = new Set<SpaceListener>();
  private readonly summaryListeners = new Map<SummaryListener, number>();
  private summaryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly now: () => Date;
  private readonly random: Random;

  constructor(seed: DemoSeed, now: () => Date = () => new Date(), random: Random = Math.random) {
    this.now = now;
    this.random = random;
    this.garageList = seed.garages;
    this.levelList = seed.levels;
    const startedAt = this.now().toISOString();
    for (const space of seed.spaces) {
      this.spaces.set(space.id, { ...space, statusChangedAt: startedAt });
    }
  }

  // ---- accounts -------------------------------------------------------------------------------

  register(request: RegisterRequest): DemoResult<AuthResponse> {
    const errors = Object.entries(validateRegistration(request)).map(([field, message]) => ({
      field,
      message,
    }));
    if (errors.length > 0) {
      return fail({
        status: 400,
        title: 'Validation failed',
        detail: 'One or more fields are invalid.',
        errors,
      });
    }
    const email = request.email.trim().toLowerCase();
    if ([...this.users.values()].some((u) => u.user.email === email)) {
      return conflict('An account with this email already exists. Sign in instead.');
    }
    const user: User = {
      id: this.nextUserId++,
      email,
      displayName: request.displayName.trim(),
      role: 'USER',
    };
    this.users.set(user.id, { user, password: request.password });
    return ok(this.issue(user));
  }

  login(request: LoginRequest): DemoResult<AuthResponse> {
    const email = request.email.trim().toLowerCase();
    const account = [...this.users.values()].find((u) => u.user.email === email);
    if (!account || account.password !== request.password) {
      return fail({
        status: 401,
        title: 'Unauthorized',
        detail: 'Email or password is incorrect.',
      });
    }
    return ok(this.issue(account.user));
  }

  myReservations(token: string | undefined): DemoResult<Reservation[]> {
    const userId = this.userIdFor(token);
    if (userId === null) return unauthorized(token);
    return ok(
      this.reservations
        .filter((r) => this.owners.get(r.id) === userId)
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
        .map((r) => ({ ...r })),
    );
  }

  private issue(user: User): AuthResponse {
    const token = `demo.${user.id}.${Math.random().toString(36).slice(2)}`;
    this.tokens.set(token, user.id);
    const expiresAt = new Date(this.now().getTime() + DEMO_TOKEN_TTL_MS).toISOString();
    return { token, expiresAt, user: { ...user } };
  }

  /** The user a token belongs to; null for no token or an unknown one. */
  private userIdFor(token: string | undefined): number | null {
    return token ? (this.tokens.get(token) ?? null) : null;
  }

  // ---- endpoints ------------------------------------------------------------------------------

  garages(): DemoResult<Garage[]> {
    return ok(this.garageList);
  }

  levels(garageId: number): DemoResult<Level[]> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    return ok(this.levelList.filter((l) => l.garageId === garageId));
  }

  spacesOn(levelId: number): DemoResult<Space[]> {
    if (!this.levelList.some((l) => l.id === levelId)) return notFound('Level', levelId);
    return ok(
      [...this.spaces.values()]
        .filter((s) => s.levelId === levelId)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((s) => ({ ...s })),
    );
  }

  summary(garageId: number): DemoResult<GarageSummary> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    return ok(this.computeSummary(garageId));
  }

  reserve(request: CreateReservation, token?: string): DemoResult<Reservation> {
    const userId = this.userIdFor(token);
    if (token && userId === null) return unauthorized(token);
    const errors = validateReservation(request);
    const fields = Object.entries(errors).map(([field, message]) => ({ field, message }));
    if (fields.length > 0) {
      return fail({
        status: 400,
        title: 'Validation failed',
        detail: 'One or more fields are invalid.',
        errors: fields,
      });
    }
    const space = this.spaces.get(request.spaceId);
    if (!space) return notFound('Space', request.spaceId);
    if (space.status !== 'FREE')
      return conflict(`Space ${space.code} is ${space.status}, not FREE`);

    const now = this.now();
    this.setStatus(space, 'RESERVED', now);
    const reservation: Reservation = {
      id: this.nextReservationId++,
      spaceId: space.id,
      spaceCode: space.code,
      levelId: space.levelId,
      driverName: request.driverName.trim(),
      plate: normalisePlate(request.plate),
      startsAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + request.minutes * 60_000).toISOString(),
      status: 'ACTIVE',
    };
    this.reservations.push(reservation);
    if (userId !== null) this.owners.set(reservation.id, userId);
    return ok({ ...reservation });
  }

  reservationsFor(plate: string): DemoResult<Reservation[]> {
    const wanted = normalisePlate(plate);
    return ok(
      this.reservations
        .filter((r) => r.plate === wanted)
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
        .map((r) => ({ ...r })),
    );
  }

  cancel(reservationId: number, token?: string): DemoResult<null> {
    const userId = this.userIdFor(token);
    if (token && userId === null) return unauthorized(token);
    const reservation = this.reservations.find((r) => r.id === reservationId);
    if (!reservation) return notFound('Reservation', reservationId);
    const owner = this.owners.get(reservationId);
    if (owner !== undefined && owner !== userId) {
      return fail({
        status: 403,
        title: 'Forbidden',
        detail: `Only the account that made reservation ${reservationId} can cancel it.`,
      });
    }
    if (reservation.status !== 'ACTIVE') {
      return conflict(`Reservation ${reservationId} is already ${reservation.status}`);
    }
    reservation.status = 'CANCELLED';
    this.release(reservation, this.now());
    return ok(null);
  }

  hourly(garageId: number, date: string): DemoResult<HourlyOccupancy> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    return ok(
      demoHourly(
        garageId,
        this.levelList.filter((l) => l.garageId === garageId),
        date,
        this.now(),
      ),
    );
  }

  simulator(): DemoResult<SimulatorSettings> {
    return ok({ ...this.settings });
  }

  updateSimulator(settings: SimulatorSettings): DemoResult<SimulatorSettings> {
    if (settings.eventsPerSecond < 0.2 || settings.eventsPerSecond > 20) {
      return fail({
        status: 400,
        title: 'Validation failed',
        errors: [{ field: 'eventsPerSecond', message: 'must be between 0.2 and 20' }],
      });
    }
    this.settings = { ...settings };
    return ok({ ...this.settings });
  }

  // ---- live updates ---------------------------------------------------------------------------

  onSpaceUpdate(listener: SpaceListener): () => void {
    this.spaceListeners.add(listener);
    return () => this.spaceListeners.delete(listener);
  }

  onSummary(garageId: number, listener: SummaryListener): () => void {
    this.summaryListeners.set(listener, garageId);
    return () => this.summaryListeners.delete(listener);
  }

  // ---- simulator ------------------------------------------------------------------------------

  start(): void {
    if (this.timer === null) this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    if (this.summaryTimer !== null) clearTimeout(this.summaryTimer);
    this.timer = null;
    this.summaryTimer = null;
  }

  /** One 250 ms tick: expire due reservations, then run the events owed at the current rate. */
  tick(): void {
    const now = this.now();
    this.expireDue(now);
    if (!this.settings.enabled) {
      this.owed = 0;
      return;
    }
    this.owed += (this.settings.eventsPerSecond * TICK_MS) / 1000;
    const due = Math.min(Math.floor(this.owed), 10);
    this.owed -= Math.floor(this.owed);
    for (let i = 0; i < due; i++) this.step(now);
  }

  step(now: Date = this.now()): void {
    // Only reservations old enough for the driver to have got here can be fulfilled.
    const arrivedBy = now.getTime() - RESERVED_CAR_MIN_DRIVE_MS;
    const due = this.reservations.filter(
      (r) => r.status === 'ACTIVE' && Date.parse(r.startsAt) <= arrivedBy,
    );
    const action = nextAction([...this.spaces.values()], due, garageHour(now), this.random);
    switch (action.kind) {
      case 'arrive':
      case 'leave': {
        const space = this.spaces.get(action.spaceId);
        if (space) this.setStatus(space, action.kind === 'arrive' ? 'OCCUPIED' : 'FREE', now);
        break;
      }
      case 'fulfil': {
        const reservation = this.reservations.find((r) => r.id === action.reservationId);
        const space = reservation && this.spaces.get(reservation.spaceId);
        if (reservation && space && space.status === 'RESERVED') {
          reservation.status = 'FULFILLED';
          this.setStatus(space, 'OCCUPIED', now);
        }
        break;
      }
      case 'none':
        break;
    }
  }

  private expireDue(now: Date): void {
    for (const reservation of this.reservations) {
      if (reservation.status === 'ACTIVE' && new Date(reservation.expiresAt) <= now) {
        reservation.status = 'EXPIRED';
        this.release(reservation, now);
      }
    }
  }

  private release(reservation: Reservation, now: Date): void {
    const space = this.spaces.get(reservation.spaceId);
    if (space?.status === 'RESERVED') this.setStatus(space, 'FREE', now);
  }

  private setStatus(space: Space, status: SpaceStatus, now: Date): void {
    space.status = status;
    space.statusChangedAt = now.toISOString();
    const update: SpaceUpdate = {
      spaceId: space.id,
      code: space.code,
      status,
      at: space.statusChangedAt,
    };
    this.spaceListeners.forEach((listener) => listener(space.levelId, update));
    this.scheduleSummary();
  }

  /** Like the server, summaries go out at most once per second. */
  private scheduleSummary(): void {
    if (this.summaryTimer !== null || this.summaryListeners.size === 0) return;
    this.summaryTimer = setTimeout(() => {
      this.summaryTimer = null;
      this.summaryListeners.forEach((garageId, listener) =>
        listener(this.computeSummary(garageId)),
      );
    }, SUMMARY_THROTTLE_MS);
  }

  private computeSummary(garageId: number): GarageSummary {
    const levels = this.levelList
      .filter((l) => l.garageId === garageId)
      .sort((a, b) => a.floorNumber - b.floorNumber)
      .map((level) => ({
        levelId: level.id,
        levelName: level.name,
        floorNumber: level.floorNumber,
        counts: count([...this.spaces.values()].filter((s) => s.levelId === level.id)),
      }));
    const totals = levels.reduce<StatusCounts>(
      (sum, l) => ({
        free: sum.free + l.counts.free,
        occupied: sum.occupied + l.counts.occupied,
        reserved: sum.reserved + l.counts.reserved,
        total: sum.total + l.counts.total,
      }),
      { free: 0, occupied: 0, reserved: 0, total: 0 },
    );
    return { garageId, levels, totals };
  }
}

export function normalisePlate(plate: string): string {
  return plate.replace(/[\s-]/g, '').toUpperCase();
}

function count(spaces: Space[]): StatusCounts {
  const free = spaces.filter((s) => s.status === 'FREE').length;
  const occupied = spaces.filter((s) => s.status === 'OCCUPIED').length;
  const reserved = spaces.filter((s) => s.status === 'RESERVED').length;
  return { free, occupied, reserved, total: spaces.length };
}

function ok<T>(data: T): DemoResult<T> {
  return { data };
}

function fail<T>(problem: ProblemDetail): DemoResult<T> {
  return { error: { status: problem.status, data: problem } };
}

function notFound<T>(resource: string, id: number): DemoResult<T> {
  return fail({ status: 404, title: 'Not found', detail: `${resource} ${id} was not found` });
}

/** Like the API: no token where one is needed, or a token this backend did not issue. */
function unauthorized<T>(token: string | undefined): DemoResult<T> {
  return fail({
    status: 401,
    title: 'Unauthorized',
    detail: token
      ? 'Your sign-in has expired or is invalid. Sign in again.'
      : 'Sign in to do this.',
  });
}

function conflict<T>(detail: string): DemoResult<T> {
  return fail({ status: 409, title: 'Conflict', detail });
}

/** The app-wide demo backend, started only while the live API is unreachable. */
export const demoBackend = new DemoBackend(seedJson as DemoSeed);
