// Shapes returned by the Spring Boot API (see the backend's *Dtos / *Response records).

export type SpaceStatus = 'FREE' | 'OCCUPIED' | 'RESERVED';
export type SpaceType = 'STANDARD' | 'EV' | 'ACCESSIBLE';
export type ReservationStatus = 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'FULFILLED';

export interface Garage {
  id: number;
  name: string;
  city: string;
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
}

export interface CreateReservation {
  spaceId: number;
  driverName: string;
  plate: string;
  minutes: number;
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
}
