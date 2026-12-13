package com.parkpulse.billing;

/**
 * How a booking was paid in the simulated checkout (no payment details are collected). PASS is set
 * by the API for a booking a monthly pass covers; it cannot be chosen at checkout.
 */
public enum PaymentMethod {
    UPI,
    CARD,
    WALLET,
    PASS
}
