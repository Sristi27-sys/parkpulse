package com.parkpulse.notification;

/** What a notification is about. */
public enum NotificationKind {
    /** A scheduled booking started: its space is now held. */
    HELD,
    /** A held space is released in a couple of minutes unless the car arrives. */
    EXPIRING,
    /** The hold ended without the car arriving. */
    EXPIRED,
    /** The booked space was taken, so the booking moved to another one. */
    MOVED
}
