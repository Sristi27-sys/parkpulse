import type {
  BuyPass,
  MonthlyPass,
  AdminAction,
  AdminActivity,
  BusyHours,
  AppNotification,
  AuthResponse,
  BookingSlot,
  Forecast,
  CreateReservation,
  Garage,
  GarageStats,
  MonthTakings,
  GarageSummary,
  HourlyOccupancy,
  Level,
  LoginRequest,
  PaymentMethod,
  ProblemDetail,
  Quote,
  DemandPricing,
  DemandPricingStatus,
  Rate,
  Receipt,
  RegisterRequest,
  Reservation,
  SimulatorSettings,
  Space,
  SpaceStatus,
  SpaceUpdate,
  StatusCounts,
  User,
} from '../api/types';
import { demandChanges, rateChanges, simulatorChange } from '../admin/activityText';
import { validateRegistration } from '../auth/validation';
import { adjust, DEFAULT_DEMAND_PRICING, demandAt, demandProblems } from '../billing/demand';
import { amountFor, GST_PERCENT, gstIn } from '../billing/pricing';
import { GARAGE_TIME_ZONE } from '../config';
import { HOLD_LEAD_MS, validateReservation } from '../reservations/validation';
import { demoHourly } from './demoAnalytics';
import { nextAction, RESERVED_CAR_MIN_DRIVE_MS, type Random } from './demoSimulator';
import seedJson from './seed.json';
import { forecast } from '../forecast/forecaster';
import { garageDate, garageHour, garageHourStart, shiftDate } from './time';

export interface DemoSeed {
  garages: Garage[];
  levels: Level[];
  spaces: Omit<Space, 'statusChangedAt'>[];
  rates?: (Rate & { garageId: number })[];
}

export type DemoResult<T> = { data: T } | { error: { status: number; data: ProblemDetail } };

export type SpaceListener = (levelId: number, update: SpaceUpdate) => void;
export type SummaryListener = (summary: GarageSummary) => void;
export type NotificationListener = (userId: number, notification: AppNotification) => void;

const TICK_MS = 250;
const DEMO_TOKEN_TTL_MS = 12 * 60 * 60_000;
const SUMMARY_THROTTLE_MS = 1_000;
/** Matches the API: warn a signed-in driver this long before their hold ends. */
export const WARN_BEFORE_MS = 2 * 60_000;
const INBOX_SIZE = 30;

/**
 * Stands in for the API when it is asleep: the same endpoints, the same rules (only FREE spaces
 * can be reserved, a reserved space only takes its reserved car, reservations expire) and the
 * same event shape as /topic/levels/{id}/spaces. Everything lives in memory.
 */
export class DemoBackend {
  private readonly garageList: Garage[];
  private readonly levelList: Level[];
  private readonly rateList: (Rate & { garageId: number })[];
  /** Paid reservations: how and when (the Reservation itself carries status and number). */
  private readonly payments = new Map<number, { method: PaymentMethod; paidAt: string }>();
  private readonly demandRules = new Map<number, DemandPricing>();
  private readonly activity: AdminActivity[] = [];
  private readonly passes: (MonthlyPass & { userId: number })[] = [];
  private readonly passPrices = new Map<number, number>();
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
  private readonly notificationListeners = new Set<NotificationListener>();
  private notifications: (AppNotification & { userId: number })[] = [];
  private nextNotificationId = 1;
  /** Reservations whose "hold ends soon" warning went out. */
  private readonly warned = new Set<number>();
  private summaryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly now: () => Date;
  private readonly random: Random;

  constructor(seed: DemoSeed, now: () => Date = () => new Date(), random: Random = Math.random) {
    this.now = now;
    this.random = random;
    this.garageList = seed.garages;
    this.levelList = seed.levels;
    // Copied: the admin page edits rates, and the seed is shared by every demo backend.
    this.rateList = (seed.rates ?? []).map((r) => ({ ...r }));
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

  notificationsFor(token: string | undefined): DemoResult<AppNotification[]> {
    const userId = this.userIdFor(token);
    if (userId === null) return unauthorized(token);
    return ok(
      this.notifications
        .filter((n) => n.userId === userId)
        .slice(0, INBOX_SIZE)
        .map((n) => ({
          id: n.id,
          kind: n.kind,
          title: n.title,
          body: n.body,
          reservationId: n.reservationId,
          createdAt: n.createdAt,
          read: n.read,
        })),
    );
  }

  markNotificationsRead(token: string | undefined): DemoResult<null> {
    const userId = this.userIdFor(token);
    if (userId === null) return unauthorized(token);
    for (const n of this.notifications) if (n.userId === userId) n.read = true;
    return ok(null);
  }

  /** Alerts for signed-in demo users, the stand-in for the STOMP user queue. */
  onNotification(listener: NotificationListener): () => void {
    this.notificationListeners.add(listener);
    return () => this.notificationListeners.delete(listener);
  }

  /** Mirrors ReservationAlerts in the API: only bookings made while signed in are notified. */
  private notify(
    reservation: Reservation,
    kind: AppNotification['kind'],
    title: string,
    body: string,
    now: Date,
  ): void {
    const userId = this.owners.get(reservation.id);
    if (userId === undefined) return;
    const notification: AppNotification = {
      id: this.nextNotificationId++,
      kind,
      title,
      body,
      reservationId: reservation.id,
      createdAt: now.toISOString(),
      read: false,
    };
    this.notifications.unshift({ ...notification, userId });
    this.notifications = this.notifications.slice(0, 200);
    this.notificationListeners.forEach((listener) => listener(userId, { ...notification }));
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
    const now = this.now();
    const errors = validateReservation(request, now.getTime());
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

    // Like the API: a slot starting within the hold lead is held right away, a later one is
    // SCHEDULED and held by tick() shortly before it starts.
    const requested = request.startsAt ? Date.parse(request.startsAt) : null;
    const startMs = requested === null || requested <= now.getTime() ? now.getTime() : requested;
    const endMs = startMs + request.minutes * 60_000;
    const holdNow = startMs <= now.getTime() + HOLD_LEAD_MS;
    if (holdNow && space.status !== 'FREE')
      return conflict(`Space ${space.code} is ${space.status}, not FREE`);
    const clash = this.overlapping(space.id, startMs, endMs);
    if (clash) {
      return conflict(
        `Space ${space.code} is already booked from ${slotTime(clash.startsAt)} to ` +
          `${slotTime(clash.expiresAt)}. Pick another time or space.`,
      );
    }

    const price = this.priceOf(space, startMs, request.minutes, request.plate);
    if (price === null) return conflict(`No rate is set for ${space.type} spaces in this garage.`);

    if (holdNow) this.setStatus(space, 'RESERVED', now);
    const reservation: Reservation = {
      id: this.nextReservationId++,
      spaceId: space.id,
      spaceCode: space.code,
      levelId: space.levelId,
      driverName: request.driverName.trim(),
      plate: normalisePlate(request.plate),
      startsAt: new Date(startMs).toISOString(),
      expiresAt: new Date(endMs).toISOString(),
      status: holdNow ? 'ACTIVE' : 'SCHEDULED',
      movedFromCode: null,
      amountPaise: price.amountPaise,
      paymentStatus: 'UNPAID',
      receiptNumber: null,
      checkInCode: newCheckInCode(),
    };
    this.reservations.push(reservation);
    if (userId !== null) this.owners.set(reservation.id, userId);
    if (price.passNumber) {
      // Covered by a monthly pass: nothing to pay, and the receipt says so.
      const day = now
        .toLocaleDateString('en-CA', { timeZone: GARAGE_TIME_ZONE })
        .replaceAll('-', '');
      reservation.paymentStatus = 'PAID';
      reservation.receiptNumber = `PP-${day}-${String(reservation.id).padStart(6, '0')}`;
      this.payments.set(reservation.id, { method: 'PASS', paidAt: now.toISOString() });
    }
    return ok({ ...reservation });
  }

  slots(spaceId: number): DemoResult<BookingSlot[]> {
    if (!this.spaces.has(spaceId)) return notFound('Space', spaceId);
    const now = this.now().getTime();
    return ok(
      this.reservations
        .filter((r) => r.spaceId === spaceId && isLive(r) && Date.parse(r.expiresAt) > now)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
        .map(({ startsAt, expiresAt, status }) => ({ startsAt, expiresAt, status })),
    );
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
    if (!isLive(reservation)) {
      return conflict(`Reservation ${reservationId} is already ${reservation.status}`);
    }
    const held = reservation.status === 'ACTIVE';
    reservation.status = 'CANCELLED';
    if (reservation.paymentStatus === 'PAID') reservation.paymentStatus = 'REFUNDED';
    if (held) this.release(reservation, this.now());
    return ok(null);
  }

  // ---- QR pass check-in -----------------------------------------------------------------------

  byCheckInCode(code: string): DemoResult<Reservation> {
    const reservation = this.findByCode(code);
    if (!reservation) return codeNotFound(code);
    return ok({ ...reservation });
  }

  checkIn(code: string): DemoResult<Reservation> {
    const reservation = this.findByCode(code);
    if (!reservation) return codeNotFound(code);
    const now = this.now();
    if (reservation.status === 'SCHEDULED') {
      if (Date.parse(reservation.startsAt) > now.getTime() + HOLD_LEAD_MS) {
        return conflict(
          `Too early: your slot starts at ${slotTime(reservation.startsAt)}. ` +
            'You can check in from 10 minutes before.',
        );
      }
      this.holdDue(now);
      if (reservation.status === 'SCHEDULED') {
        return conflict('Every space is taken right now. Please wait a moment and try again.');
      }
    }
    if (reservation.status === 'FULFILLED') {
      return conflict('This pass has already been used to check in.');
    }
    if (reservation.status !== 'ACTIVE') {
      return conflict(
        `This reservation is ${reservation.status.toLowerCase()}, so its pass no longer works.`,
      );
    }
    const space = this.spaces.get(reservation.spaceId);
    reservation.status = 'FULFILLED';
    if (space) this.setStatus(space, 'OCCUPIED', now);
    return ok({ ...reservation });
  }

  private findByCode(code: string): Reservation | undefined {
    const wanted = code.replace(/[\s-]/g, '').toUpperCase();
    return this.reservations.find((r) => r.checkInCode === wanted);
  }

  // ---- pricing and the simulated checkout -----------------------------------------------------

  /** The API's forecast, from the demo's own week of history and its current occupancy. */
  forecast(garageId: number, hours: number): DemoResult<Forecast> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    if (!Number.isInteger(hours) || hours < 1 || hours > 24) {
      return fail({
        status: 400,
        title: 'Validation failed',
        errors: [{ field: 'hours', message: 'must be between 1 and 24' }],
      });
    }
    const now = this.now();
    const hourStart = garageHourStart(garageDate(now), garageHour(now)).getTime();
    return ok({
      garageId,
      timezone: GARAGE_TIME_ZONE,
      generatedAt: now.toISOString(),
      currentPercent: Math.round(this.occupiedNow(garageId) * 10) / 10,
      basedOnDays: 7,
      hours: this.forecastPoints(garageId, hours).map((p, i) => ({
        startsAt: new Date(hourStart + (i + 1) * 3_600_000).toISOString(),
        ...p,
      })),
    });
  }

  /** The next `hours` hours of forecast, from the demo's week of history and occupancy now. */
  private forecastPoints(garageId: number, hours: number) {
    const now = this.now();
    const today = garageDate(now);
    const levels = this.levelList.filter((l) => l.garageId === garageId);
    const history = Array.from({ length: 7 }, (_, i) =>
      demoHourly(garageId, levels, shiftDate(today, i - 7), now).overall.hours.map(
        (h) => h.occupancyPercent,
      ),
    );
    return forecast(history, garageHour(now), this.occupiedNow(garageId), hours);
  }

  /** Spaces with a car in them, as a percent of all the garage's spaces. */
  private occupiedNow(garageId: number): number {
    return this.shareOf(garageId, (s) => s.status === 'OCCUPIED');
  }

  /** Spaces with a car in them or held for one: what demand pricing goes by "now", as the API. */
  private takenNow(garageId: number): number {
    return this.shareOf(garageId, (s) => s.status !== 'FREE');
  }

  private shareOf(garageId: number, counts: (space: Space) => boolean): number {
    const levelIds = new Set(
      this.levelList.filter((l) => l.garageId === garageId).map((l) => l.id),
    );
    const here = [...this.spaces.values()].filter((s) => levelIds.has(s.levelId));
    return here.length === 0 ? 0 : (100 * here.filter(counts).length) / here.length;
  }

  /** Admin page figures. Demo mode has no admin login: the data is this browser's own. */
  adminStats(garageId: number): DemoResult<GarageStats> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    const today = garageDate(this.now());
    const levels = new Set(this.levelList.filter((l) => l.garageId === garageId).map((l) => l.id));
    const here = this.reservations.filter((r) => levels.has(r.levelId));
    const paidToday = here.filter((r) => {
      const paidAt = this.payments.get(r.id)?.paidAt;
      return (
        r.paymentStatus === 'PAID' && paidAt !== undefined && garageDate(new Date(paidAt)) === today
      );
    });
    return ok({
      garageId,
      bookingsToday: here.filter((r) => garageDate(new Date(r.startsAt)) === today).length,
      activeHolds: here.filter((r) => r.status === 'ACTIVE').length,
      scheduled: here.filter((r) => r.status === 'SCHEDULED').length,
      paidToday: paidToday.length,
      revenuePaiseToday: paidToday.reduce((sum, r) => sum + r.amountPaise, 0),
    });
  }

  /** A month's takings day by day, like the API (refunds excluded). `month` is YYYY-MM. */
  adminTakings(garageId: number, month?: string): DemoResult<MonthTakings> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    const thisMonth = garageDate(this.now()).slice(0, 7);
    const wanted = month?.trim() || thisMonth;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(wanted)) return badMonth('must look like 2026-12');
    if (wanted > thisMonth) return badMonth('must not be after this month');

    const levels = new Set(this.levelList.filter((l) => l.garageId === garageId).map((l) => l.id));
    const byDay = new Map<string, { paid: number; revenuePaise: number }>();
    for (const r of this.reservations) {
      const paidAt = this.payments.get(r.id)?.paidAt;
      if (!levels.has(r.levelId) || r.paymentStatus !== 'PAID' || !paidAt) continue;
      if (r.amountPaise === 0) continue; // covered by a monthly pass
      const day = garageDate(new Date(paidAt));
      if (!day.startsWith(wanted)) continue;
      const sum = byDay.get(day) ?? { paid: 0, revenuePaise: 0 };
      byDay.set(day, { paid: sum.paid + 1, revenuePaise: sum.revenuePaise + r.amountPaise });
    }
    const [y, m] = wanted.split('-').map(Number) as [number, number];
    const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const days = Array.from({ length }, (_, i) => {
      const date = `${wanted}-${String(i + 1).padStart(2, '0')}`;
      return { date, ...(byDay.get(date) ?? { paid: 0, revenuePaise: 0 }) };
    });
    return ok({
      garageId,
      month: wanted,
      paid: days.reduce((sum, d) => sum + d.paid, 0),
      revenuePaise: days.reduce((sum, d) => sum + d.revenuePaise, 0),
      ...this.passSales(garageId, wanted),
      days,
    });
  }

  /** As the API's CSV: the month's paid bookings, no driver details. */
  adminTakingsCsv(garageId: number, month?: string): DemoResult<string> {
    const takings = this.adminTakings(garageId, month);
    if ('error' in takings) return takings;
    const wanted = takings.data.month;
    const levels = new Set(this.levelList.filter((l) => l.garageId === garageId).map((l) => l.id));
    const rows = this.reservations
      .flatMap((r) => {
        const payment = this.payments.get(r.id);
        if (!levels.has(r.levelId) || r.paymentStatus !== 'PAID' || !payment) return [];
        if (r.amountPaise === 0) return [];
        if (!garageDate(new Date(payment.paidAt)).startsWith(wanted)) return [];
        return [{ r, payment }];
      })
      .sort((a, b) => a.payment.paidAt.localeCompare(b.payment.paidAt) || a.r.id - b.r.id)
      .map(({ r, payment }) =>
        [
          r.receiptNumber ?? '',
          localMinute(payment.paidAt),
          r.spaceCode,
          this.spaces.get(r.spaceId)?.type ?? '',
          localMinute(r.startsAt),
          String(Math.round((Date.parse(r.expiresAt) - Date.parse(r.startsAt)) / 60_000)),
          (r.amountPaise / 100).toFixed(2),
          (gstIn(r.amountPaise) / 100).toFixed(2),
          payment.method,
        ].join(','),
      );
    const header =
      'receipt_number,paid_at,space,space_type,starts_at,minutes,amount_inr,gst_inr,method';
    const passRows = this.passes
      .filter((p) => p.garageId === garageId && garageDate(new Date(p.paidAt)).startsWith(wanted))
      .map((p) =>
        [
          p.passNumber,
          localMinute(p.paidAt),
          '',
          'MONTHLY_PASS',
          `${p.month}-01 00:00`,
          '',
          (p.pricePaise / 100).toFixed(2),
          (gstIn(p.pricePaise) / 100).toFixed(2),
          p.paymentMethod,
        ].join(','),
      );
    return ok([header, ...rows, ...passRows].map((line) => `${line}\r\n`).join(''));
  }

  // ---- monthly passes ---------------------------------------------------------------------------

  passPrice(garageId: number): DemoResult<{ garageId: number; pricePaise: number }> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    const standard = this.rateList.find(
      (r) => r.garageId === garageId && r.spaceType === 'STANDARD',
    );
    const pricePaise =
      this.passPrices.get(garageId) ?? (standard ? standard.paisePerHour * 50 : null);
    if (pricePaise === null) return conflict('No monthly pass is sold at this garage.');
    return ok({ garageId, pricePaise });
  }

  updatePassPrice(
    garageId: number,
    pricePaise: number,
  ): DemoResult<{ garageId: number; pricePaise: number }> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    if (!Number.isInteger(pricePaise) || pricePaise < 100 || pricePaise > 10_000_000) {
      return fail({
        status: 400,
        title: 'Validation failed',
        errors: [{ field: 'pricePaise', message: 'must be between ₹1 and ₹1,00,000' }],
      });
    }
    const before = this.passPrice(garageId);
    const old = 'data' in before ? before.data.pricePaise : null;
    if (old !== pricePaise) {
      const from = old === null ? '' : `${rupeesText(old)} → `;
      this.log(garageId, 'PASS_PRICE', `Monthly pass: ${from}${rupeesText(pricePaise)}`);
    }
    this.passPrices.set(garageId, pricePaise);
    return ok({ garageId, pricePaise });
  }

  myPasses(token: string | undefined): DemoResult<MonthlyPass[]> {
    const userId = this.userIdFor(token);
    if (userId === null) return unauthorized(token);
    return ok(
      this.passes
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.month.localeCompare(a.month) || b.id - a.id)
        .map((p) => withoutOwner(p)),
    );
  }

  buyPass(request: BuyPass, token: string | undefined): DemoResult<MonthlyPass> {
    const userId = this.userIdFor(token);
    if (userId === null) return unauthorized(token);
    const price = this.passPrice(request.garageId);
    if ('error' in price) return price;
    const invalid = (field: string, message: string) =>
      fail<MonthlyPass>({ status: 400, title: 'Validation failed', errors: [{ field, message }] });
    if (!/^[A-Za-z0-9 -]{4,16}$/.test(request.plate))
      return invalid('plate', 'must be 4-16 letters, digits, spaces or hyphens');
    if (!['UPI', 'CARD', 'WALLET'].includes(request.method))
      return invalid('method', 'must be UPI, CARD or WALLET');
    const thisMonth = garageDate(this.now()).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(request.month))
      return invalid('month', 'must look like 2026-12');
    if (request.month !== thisMonth && request.month !== nextMonthOf(thisMonth))
      return invalid('month', 'must be this month or next');
    const plate = normalisePlate(request.plate);
    const taken = this.passes.some(
      (p) => p.garageId === request.garageId && p.plate === plate && p.month === request.month,
    );
    if (taken) return conflict(`This car already has a pass for this garage in ${request.month}.`);
    const id = this.passes.length + 1;
    const pass = {
      id,
      passNumber: `PASS-${request.month.replace('-', '')}-${String(id).padStart(6, '0')}`,
      garageId: request.garageId,
      garageName: this.garageList.find((g) => g.id === request.garageId)?.name ?? '',
      plate,
      month: request.month,
      pricePaise: price.data.pricePaise,
      paymentMethod: request.method,
      paidAt: this.now().toISOString(),
      userId,
    };
    this.passes.push(pass);
    return ok(withoutOwner(pass));
  }

  private passCovering(garageId: number, plate: string, startMs: number) {
    const month = garageDate(new Date(startMs)).slice(0, 7);
    const car = normalisePlate(plate);
    return this.passes.find((p) => p.garageId === garageId && p.plate === car && p.month === month);
  }

  private passSales(garageId: number, month: string) {
    const sold = this.passes.filter(
      (p) => p.garageId === garageId && garageDate(new Date(p.paidAt)).startsWith(month),
    );
    return {
      passesSold: sold.length,
      passRevenuePaise: sold.reduce((sum, p) => sum + p.pricePaise, 0),
    };
  }

  /** As the API: average occupancy by weekday and hour over the past weeks of demo history. */
  adminBusyHours(garageId: number, weeks: number): DemoResult<BusyHours> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 8) {
      return fail({
        status: 400,
        title: 'Validation failed',
        errors: [{ field: 'weeks', message: 'must be between 1 and 8' }],
      });
    }
    const now = this.now();
    const today = garageDate(now);
    const levels = this.levelList.filter((l) => l.garageId === garageId);
    const sum = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    const count = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    for (let d = 1; d <= weeks * 7; d++) {
      const date = shiftDate(today, -d);
      // getUTCDay of the calendar date: 0 is Sunday; the API counts Monday as 1.
      const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
      demoHourly(garageId, levels, date, now).overall.hours.forEach((h) => {
        if (h.occupancyPercent === null) return;
        sum[dow]![h.hour]! += h.occupancyPercent;
        count[dow]![h.hour]! += 1;
      });
    }
    const cells = sum.flatMap((hours, dow) =>
      hours.map((total, hour) => {
        const n = count[dow]![hour]!;
        return {
          dayOfWeek: dow + 1,
          hour,
          percent: n === 0 ? null : Math.round((total / n) * 10) / 10,
        };
      }),
    );
    return ok({ garageId, timezone: GARAGE_TIME_ZONE, weeks, basedOnDays: weeks * 7, cells });
  }

  /** Admin changes made in this browser, newest first. */
  adminActivity(limit = 50): DemoResult<AdminActivity[]> {
    return ok(this.activity.slice(0, limit).map((a) => ({ ...a })));
  }

  private log(garageId: number | null, action: AdminAction, summary: string): void {
    this.activity.unshift({
      id: this.activity.length + 1,
      at: this.now().toISOString(),
      actor: 'You (demo)',
      garageId,
      garageName: this.garageList.find((g) => g.id === garageId)?.name ?? null,
      action,
      summary,
    });
  }

  updateRates(garageId: number, updates: Rate[]): DemoResult<Rate[]> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    const errors = updates.flatMap((u, i) =>
      Number.isInteger(u.paisePerHour) && u.paisePerHour >= 100 && u.paisePerHour <= 100_000
        ? []
        : [{ field: `rates[${i}].paisePerHour`, message: 'must be between ₹1 and ₹1,000' }],
    );
    if (new Set(updates.map((u) => u.spaceType)).size !== updates.length) {
      errors.push({ field: 'rates', message: 'must list each kind of space once' });
    }
    if (updates.length === 0) errors.push({ field: 'rates', message: 'must not be empty' });
    if (errors.length > 0) return fail({ status: 400, title: 'Validation failed', errors });
    const changes = rateChanges(
      this.rateList.filter((r) => r.garageId === garageId),
      updates,
    );
    if (changes) this.log(garageId, 'RATES', `Rates: ${changes}`);
    for (const update of updates) {
      const existing = this.rateList.find(
        (r) => r.garageId === garageId && r.spaceType === update.spaceType,
      );
      if (existing) existing.paisePerHour = update.paisePerHour;
      else this.rateList.push({ garageId, ...update });
    }
    return this.rates(garageId);
  }

  rates(garageId: number): DemoResult<Rate[]> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    return ok(
      this.rateList
        .filter((r) => r.garageId === garageId)
        .map(({ spaceType, paisePerHour }) => ({ spaceType, paisePerHour })),
    );
  }

  /** A later `startsAt` (ISO) is priced at the occupancy forecast for that hour. */
  quote(spaceId: number, minutes: number, startsAt?: string, plate?: string): DemoResult<Quote> {
    const space = this.spaces.get(spaceId);
    if (!space) return notFound('Space', spaceId);
    const now = this.now().getTime();
    const requested = startsAt ? Date.parse(startsAt) : NaN;
    const price = this.priceOf(
      space,
      Number.isNaN(requested) || requested < now ? now : requested,
      minutes,
      plate,
    );
    if (price === null) return conflict(`No rate is set for ${space.type} spaces in this garage.`);
    return ok(price);
  }

  adminDemandPricing(garageId: number): DemoResult<DemandPricingStatus> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    const rule = this.demandRule(garageId);
    const occupancyNow = Math.round(this.takenNow(garageId) * 10) / 10;
    return ok({ rule: { ...rule }, occupancyNow, now: demandAt(rule, occupancyNow) });
  }

  updateDemandPricing(garageId: number, rule: DemandPricing): DemoResult<DemandPricingStatus> {
    if (!this.garageList.some((g) => g.id === garageId)) return notFound('Garage', garageId);
    const problems = Object.entries(demandProblems(rule));
    if (problems.length > 0) {
      const [field, message] = problems[0]!;
      return fail({ status: 400, title: 'Validation failed', errors: [{ field, message }] });
    }
    const changes = demandChanges(this.demandRule(garageId), rule);
    if (changes) this.log(garageId, 'DEMAND_PRICING', `Demand pricing: ${changes}`);
    this.demandRules.set(garageId, { ...rule });
    return this.adminDemandPricing(garageId);
  }

  pay(reservationId: number, method: PaymentMethod, token?: string): DemoResult<Reservation> {
    const found = this.manageable(reservationId, token, 'pay for');
    if ('error' in found) return found;
    const reservation = found.data;
    if (reservation.paymentStatus !== 'UNPAID') {
      return conflict(`Reservation ${reservationId} is already ${reservation.paymentStatus}`);
    }
    if (reservation.status === 'CANCELLED' || reservation.status === 'EXPIRED') {
      return conflict(
        `Reservation ${reservationId} is ${reservation.status}; there is nothing to pay`,
      );
    }
    const now = this.now();
    const day = now.toLocaleDateString('en-CA', { timeZone: GARAGE_TIME_ZONE }).replaceAll('-', '');
    reservation.paymentStatus = 'PAID';
    reservation.receiptNumber = `PP-${day}-${String(reservationId).padStart(6, '0')}`;
    this.payments.set(reservationId, { method, paidAt: now.toISOString() });
    return ok({ ...reservation });
  }

  receipt(reservationId: number, token?: string): DemoResult<Receipt> {
    const found = this.manageable(reservationId, token, 'see the receipt of');
    if ('error' in found) return found;
    const r = found.data;
    const payment = this.payments.get(reservationId);
    if (!r.receiptNumber || !payment) {
      return fail({
        status: 404,
        title: 'Not found',
        detail: `No receipt yet: reservation ${reservationId} is not paid`,
      });
    }
    const space = this.spaces.get(r.spaceId)!;
    const level = this.levelList.find((l) => l.id === space.levelId);
    const garage = this.garageList.find((g) => g.id === level?.garageId);
    return ok({
      receiptNumber: r.receiptNumber,
      reservationId: r.id,
      paidAt: payment.paidAt,
      method: payment.method,
      paymentStatus: r.paymentStatus,
      garageName: garage?.name ?? '',
      garageCity: garage?.city ?? '',
      spaceCode: r.spaceCode,
      spaceType: space.type,
      driverName: r.driverName,
      plate: r.plate,
      startsAt: r.startsAt,
      expiresAt: r.expiresAt,
      minutes: Math.round((Date.parse(r.expiresAt) - Date.parse(r.startsAt)) / 60_000),
      totalPaise: r.amountPaise,
      gstPaise: gstIn(r.amountPaise),
      gstPercent: GST_PERCENT,
    });
  }

  private demandRule(garageId: number): DemandPricing {
    return this.demandRules.get(garageId) ?? DEFAULT_DEMAND_PRICING;
  }

  /** As the API: the base rate moved by demand when the booking starts. */
  private priceOf(space: Space, startMs: number, minutes: number, plate?: string): Quote | null {
    const base = this.rateFor(space);
    const garageId = this.levelList.find((l) => l.id === space.levelId)?.garageId;
    if (base === null || garageId === undefined) return null;
    const now = this.now();
    const today = garageDate(now);
    const hourStart = garageHourStart(today, garageHour(now)).getTime();
    const ahead = Math.floor((startMs - hourStart) / 3_600_000);
    const expected =
      startMs > now.getTime() && ahead > 0
        ? this.forecastPoints(garageId, Math.min(ahead, 8 * 24)).at(-1)?.percent
        : undefined;
    const percent = Math.round((expected ?? this.takenNow(garageId)) * 10) / 10;
    const adjustment = demandAt(this.demandRule(garageId), percent);
    const perHour = adjust(base, adjustment.percent);
    const pass = plate ? this.passCovering(garageId, plate, startMs) : undefined;
    return {
      passNumber: pass?.passNumber ?? null,
      spaceId: space.id,
      spaceType: space.type,
      minutes,
      paisePerHour: perHour,
      amountPaise: pass ? 0 : amountFor(perHour, minutes),
      basePaisePerHour: base,
      demandTier: adjustment.tier,
      adjustmentPercent: adjustment.percent,
      demandPercent: percent,
    };
  }

  private rateFor(space: Space): number | null {
    const garageId = this.levelList.find((l) => l.id === space.levelId)?.garageId;
    return (
      this.rateList.find((r) => r.garageId === garageId && r.spaceType === space.type)
        ?.paisePerHour ?? null
    );
  }

  /** The reservation, if the caller may manage it (as for cancelling). */
  private manageable(
    reservationId: number,
    token: string | undefined,
    verb: string,
  ): DemoResult<Reservation> {
    const userId = this.userIdFor(token);
    if (token && userId === null) return unauthorized(token);
    const reservation = this.reservations.find((r) => r.id === reservationId);
    if (!reservation) return notFound('Reservation', reservationId);
    const owner = this.owners.get(reservationId);
    if (owner !== undefined && owner !== userId) {
      return fail({
        status: 403,
        title: 'Forbidden',
        detail: `Only the account that made reservation ${reservationId} can ${verb} it.`,
      });
    }
    return ok(reservation);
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
    const change = simulatorChange(this.settings, settings);
    if (change) this.log(null, 'SIMULATOR', `Simulator: ${change}`);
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
    this.holdDue(now);
    this.warnExpiring(now);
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
      if (isLive(reservation) && new Date(reservation.expiresAt) <= now) {
        const held = reservation.status === 'ACTIVE';
        reservation.status = 'EXPIRED';
        if (held) {
          this.release(reservation, now);
          this.notify(
            reservation,
            'EXPIRED',
            `Hold on ${reservation.spaceCode} expired`,
            `The car did not arrive by ${clockTime(reservation.expiresAt)}, so the space was ` +
              'released. Book again from the live map.',
            now,
          );
        }
      }
    }
  }

  /** Warns signed-in drivers whose held space is released in two minutes unless they arrive. */
  warnExpiring(now: Date = this.now()): void {
    for (const reservation of this.reservations) {
      const left = Date.parse(reservation.expiresAt) - now.getTime();
      if (reservation.status !== 'ACTIVE' || left <= 0 || left > WARN_BEFORE_MS) continue;
      if (this.warned.has(reservation.id) || !this.owners.has(reservation.id)) continue;
      this.warned.add(reservation.id);
      const minutes = Math.max(1, Math.floor(left / 60_000) + 1);
      this.notify(
        reservation,
        'EXPIRING',
        `Hold on ${reservation.spaceCode} ends in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
        `Arrive and check in before ${clockTime(reservation.expiresAt)}, or the space is released.`,
        now,
      );
    }
  }

  /**
   * Scheduled bookings about to start take their space, or the best free one with an open slot if
   * a car is parked there; with none free they wait for the next tick.
   */
  holdDue(now: Date = this.now()): void {
    const holdBy = now.getTime() + HOLD_LEAD_MS;
    for (const reservation of this.reservations) {
      if (reservation.status !== 'SCHEDULED' || Date.parse(reservation.startsAt) > holdBy) continue;
      const space = this.spaces.get(reservation.spaceId);
      if (!space) continue;
      if (space.status === 'FREE') {
        reservation.status = 'ACTIVE';
        this.setStatus(space, 'RESERVED', now);
        this.notify(
          reservation,
          'HELD',
          `Space ${space.code} is held for you`,
          `Your booking has started. Check in before ${clockTime(reservation.expiresAt)} or the ` +
            'space is released.',
          now,
        );
        continue;
      }
      const alternative = this.alternativeFor(reservation, space);
      if (!alternative) continue;
      reservation.movedFromCode ??= space.code;
      reservation.spaceId = alternative.id;
      reservation.spaceCode = alternative.code;
      reservation.levelId = alternative.levelId;
      reservation.status = 'ACTIVE';
      this.setStatus(alternative, 'RESERVED', now);
      this.notify(
        reservation,
        'MOVED',
        `Your booking moved to ${alternative.code}`,
        `A car was parked in ${reservation.movedFromCode}, so we held ${alternative.code} instead ` +
          `(same type, nearest free). Check in before ${clockTime(reservation.expiresAt)}.`,
        now,
      );
    }
  }

  /** Same kind of space first, then the same level, then the shortest walk (see the API). */
  private alternativeFor(reservation: Reservation, original: Space): Space | null {
    const floor = (s: Space) => this.levelList.find((l) => l.id === s.levelId)?.floorNumber ?? 0;
    const garageOf = (s: Space) => this.levelList.find((l) => l.id === s.levelId)?.garageId;
    const centre = (s: Space) => [s.x + s.w / 2, s.y + s.h / 2] as const;
    const [ox, oy] = centre(original);
    const start = Date.parse(reservation.startsAt);
    const end = Date.parse(reservation.expiresAt);
    const candidates = [...this.spaces.values()].filter(
      (s) =>
        s.id !== original.id &&
        s.status === 'FREE' &&
        garageOf(s) === garageOf(original) &&
        (s.type !== 'ACCESSIBLE' || original.type === 'ACCESSIBLE') &&
        !this.overlapping(s.id, start, end, reservation.id),
    );
    const score = (s: Space) => {
      const [x, y] = centre(s);
      return [
        s.type === original.type ? 0 : 1,
        Math.abs(floor(s) - floor(original)),
        Math.hypot(x - ox, y - oy),
      ];
    };
    candidates.sort((a, b) => {
      const [a1, a2, a3] = score(a);
      const [b1, b2, b3] = score(b);
      return a1! - b1! || a2! - b2! || a3! - b3!;
    });
    return candidates[0] ?? null;
  }

  /** A live booking of the space overlapping [start, end), other than `excludeId`. */
  private overlapping(
    spaceId: number,
    start: number,
    end: number,
    excludeId = -1,
  ): Reservation | undefined {
    return this.reservations.find(
      (r) =>
        r.id !== excludeId &&
        r.spaceId === spaceId &&
        isLive(r) &&
        Date.parse(r.startsAt) < end &&
        Date.parse(r.expiresAt) > start,
    );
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

/** Same alphabet as the API: no look-alikes (0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Not from the simulator's (seedable) random source, so codes do not change its sequence. */
function newCheckInCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function codeNotFound<T>(code: string): DemoResult<T> {
  return fail({
    status: 404,
    title: 'Not found',
    detail: `No reservation has the check-in code ${code}`,
  });
}

function isLive(r: Reservation): boolean {
  return r.status === 'SCHEDULED' || r.status === 'ACTIVE';
}

/** "12 Dec, 17:00" in garage time, as in the API's messages. */
function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: GARAGE_TIME_ZONE,
  });
}

function slotTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: GARAGE_TIME_ZONE,
  });
}

const minuteFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: GARAGE_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "2026-12-13 18:05" in garage time, as the API's CSV. */
function localMinute(iso: string): string {
  const at = new Date(iso);
  return `${garageDate(at)} ${minuteFormat.format(at)}`;
}

function withoutOwner(pass: MonthlyPass & { userId: number }): MonthlyPass {
  const shown: MonthlyPass & { userId?: number } = { ...pass };
  delete shown.userId;
  return shown;
}

function nextMonthOf(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

function rupeesText(paise: number): string {
  return paise % 100 === 0 ? `₹${paise / 100}` : `₹${(paise / 100).toFixed(2)}`;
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

function badMonth<T>(message: string): DemoResult<T> {
  return fail({ status: 400, title: 'Validation failed', errors: [{ field: 'month', message }] });
}

function conflict<T>(detail: string): DemoResult<T> {
  return fail({ status: 409, title: 'Conflict', detail });
}

/** The app-wide demo backend, started only while the live API is unreachable. */
export const demoBackend = new DemoBackend(seedJson as DemoSeed);
