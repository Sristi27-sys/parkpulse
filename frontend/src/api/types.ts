// Shapes returned by the Spring Boot API (see the backend's *Dtos / *Response records).

export type SpaceStatus = 'FREE' | 'OCCUPIED' | 'RESERVED';
export type SpaceType = 'STANDARD' | 'EV' | 'ACCESSIBLE';
/** SCHEDULED: booked for a later slot, the space is not held yet. ACTIVE: the space is held. */
export type ReservationStatus = 'SCHEDULED' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'FULFILLED';

export interface Garage {
  id: number;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
}

/** Expected occupancy for the coming hours (see the API's OccupancyForecaster). */
export interface Forecast {
  garageId: number;
  timezone: string;
  generatedAt: string;
  currentPercent: number;
  /** Past days the pattern comes from; 0 means no history yet (a flat guess). */
  basedOnDays: number;
  hours: { startsAt: string; hour: number; percent: number; low: number; high: number }[];
}

/** Admin: a garage's day so far (garage local time). */
export interface GarageStats {
  garageId: number;
  bookingsToday: number;
  activeHolds: number;
  scheduled: number;
  paidToday: number;
  revenuePaiseToday: number;
}

/** Admin: one day's checkouts and takings (garage local date, YYYY-MM-DD). */
export interface DayTakings {
  date: string;
  paid: number;
  revenuePaise: number;
}

/** Admin: a month's takings (YYYY-MM), every day of it listed. Refunds excluded. */
export interface MonthTakings {
  garageId: number;
  month: string;
  paid: number;
  revenuePaise: number;
  days: DayTakings[];
  /** Monthly passes sold in the month, and what they brought in. */
  passesSold: number;
  passRevenuePaise: number;
}

/** width / height are map units; the floor map scales them to the canvas. */
export interface Level {
  id: number;
  garageId: number;
  name: string;
  floorNumber: number;
  width: number;
  height: number;
}

export interface Space {
  id: number;
  levelId: number;
  code: string;
  x: number;
  y: number;
  w: number;
  h: number;
  status: SpaceStatus;
  type: SpaceType;
  /** ISO instant of the last status change. */
  statusChangedAt: string;
}

/** STOMP payload on /topic/levels/{levelId}/spaces. */
export interface SpaceUpdate {
  spaceId: number;
  code: string;
  status: SpaceStatus;
  at: string;
}

export interface StatusCounts {
  free: number;
  occupied: number;
  reserved: number;
  total: number;
}

export interface LevelSummary {
  levelId: number;
  levelName: string;
  floorNumber: number;
  counts: StatusCounts;
}

export interface GarageSummary {
  garageId: number;
  levels: LevelSummary[];
  totals: StatusCounts;
}

export interface Reservation {
  id: number;
  spaceId: number;
  spaceCode: string;
  levelId: number;
  driverName: string;
  plate: string;
  startsAt: string;
  expiresAt: string;
  status: ReservationStatus;
  /** Set when the booking had to move because a car was parked in its space. */
  movedFromCode: string | null;
  /** Price fixed at booking time, in paise, GST included. */
  amountPaise: number;
  paymentStatus: PaymentStatus;
  receiptNumber: string | null;
  /** The secret on the QR pass; whoever has it can check in. */
  checkInCode: string;
}

/** Server alerts about a booking, plus FREE: a watched space freed up (raised in the browser). */
export type NotificationKind = 'HELD' | 'EXPIRING' | 'EXPIRED' | 'MOVED' | 'FREE';

/** An alert in the bell menu; signed-in users also get them live on /user/queue/notifications. */
export interface AppNotification {
  id: number;
  kind: NotificationKind;
  title: string;
  body: string;
  reservationId: number | null;
  createdAt: string;
  read: boolean;
}

export type PaymentStatus = 'UNPAID' | 'PAID' | 'REFUNDED';
/** PASS is set by the API for a booking a monthly pass covers; it is not offered at checkout. */
export type PaymentMethod = 'UPI' | 'CARD' | 'WALLET' | 'PASS';
export type CheckoutMethod = Exclude<PaymentMethod, 'PASS'>;

/** A monthly pass: one car's bookings at one garage in one calendar month are free. */
export interface MonthlyPass {
  id: number;
  passNumber: string;
  garageId: number;
  garageName: string;
  plate: string;
  /** "2026-12", garage time. */
  month: string;
  pricePaise: number;
  paymentMethod: CheckoutMethod;
  paidAt: string;
}

export interface BuyPass {
  garageId: number;
  plate: string;
  month: string;
  method: CheckoutMethod;
}

export interface Rate {
  spaceType: SpaceType;
  paisePerHour: number;
}

/** Admin: average occupancy by day of the week and hour over the past weeks. */
export interface BusyHours {
  garageId: number;
  timezone: string;
  weeks: number;
  /** Past days with data that the averages come from. */
  basedOnDays: number;
  /** 7 × 24 cells, Monday 00:00 first; dayOfWeek 1 is Monday, percent null with no data. */
  cells: { dayOfWeek: number; hour: number; percent: number | null }[];
}

export type AdminAction = 'RATES' | 'DEMAND_PRICING' | 'SIMULATOR' | 'PASS_PRICE';

/** Admin: one change an admin made. */
export interface AdminActivity {
  id: number;
  at: string;
  actor: string;
  garageId: number | null;
  garageName: string | null;
  action: AdminAction;
  summary: string;
}

export type DemandTier = 'QUIET' | 'NORMAL' | 'BUSY' | 'FULL';

/** The tier at some occupancy and the change to the hourly rate, in percent (negative is cheaper). */
export interface DemandAdjustment {
  tier: DemandTier;
  percent: number;
}

/** How a garage's hourly rate moves with occupancy (thresholds are percent of spaces taken). */
export interface DemandPricing {
  enabled: boolean;
  quietBelow: number;
  quietDiscount: number;
  busyFrom: number;
  busySurcharge: number;
  fullFrom: number;
  fullSurcharge: number;
}

/** Admin: a garage's demand pricing and what it does at the current occupancy. */
export interface DemandPricingStatus {
  rule: DemandPricing;
  occupancyNow: number;
  now: DemandAdjustment;
}

export interface Quote {
  spaceId: number;
  spaceType: SpaceType;
  minutes: number;
  /** The hourly rate after demand pricing. */
  paisePerHour: number;
  amountPaise: number;
  /** The garage's rate before demand pricing. */
  basePaisePerHour: number;
  demandTier: DemandTier;
  adjustmentPercent: number;
  /** Occupancy now, or as forecast for a later start. */
  demandPercent: number;
  /** The monthly pass that makes this booking free, if the plate has one. */
  passNumber: string | null;
}

export interface Receipt {
  receiptNumber: string;
  reservationId: number;
  paidAt: string;
  method: PaymentMethod;
  paymentStatus: PaymentStatus;
  garageName: string;
  garageCity: string;
  spaceCode: string;
  spaceType: SpaceType;
  driverName: string;
  plate: string;
  startsAt: string;
  expiresAt: string;
  minutes: number;
  totalPaise: number;
  gstPaise: number;
  gstPercent: number;
}

export interface CreateReservation {
  spaceId: number;
  driverName: string;
  plate: string;
  minutes: number;
  /** ISO instant of a later slot, up to 7 days ahead; omitted for now. */
  startsAt?: string;
}

/** A booked slot of a space, without the driver's details. */
export interface BookingSlot {
  startsAt: string;
  expiresAt: string;
  status: ReservationStatus;
}

export interface HourPoint {
  hour: number;
  /** null for hours that have not happened yet. */
  occupancyPercent: number | null;
}

export interface OccupancySeries {
  levelId: number | null;
  name: string;
  hours: HourPoint[];
  peak: HourPoint | null;
}

export interface HourlyOccupancy {
  garageId: number;
  date: string;
  timezone: string;
  overall: OccupancySeries;
  levels: OccupancySeries[];
}

export interface SimulatorSettings {
  enabled: boolean;
  eventsPerSecond: number;
}

export type UserRole = 'USER' | 'ADMIN';

export interface User {
  id: number;
  email: string;
  displayName: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: User;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/** RFC 9457 error body. Validation errors carry `errors`. */
export interface ProblemDetail {
  title?: string;
  status: number;
  detail?: string;
  errors?: { field: string; message: string }[];
  /** The request's trace id, for finding its logs and spans. */
  traceId?: string;
}
