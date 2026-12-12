package com.parkpulse.billing;

/** UNPAID until the (simulated) checkout; REFUNDED when a paid booking is cancelled. */
public enum PaymentStatus {
    UNPAID,
    PAID,
    REFUNDED
}
