package com.parkpulse.reservation;

/**
 * SCHEDULED: booked for a later slot, the space is not held yet. ACTIVE: the space is held
 * (RESERVED) for the driver. The other three are final.
 */
public enum ReservationStatus {
    SCHEDULED,
    ACTIVE,
    EXPIRED,
    CANCELLED,
    FULFILLED;

    /** Still holds, or will hold, its space for its time slot. */
    public boolean isLive() {
        return this == SCHEDULED || this == ACTIVE;
    }
}
