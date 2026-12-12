package com.parkpulse.notification;

import java.time.Instant;

/** A notification as the inbox and the live queue send it. */
public record NotificationResponse(Long id, NotificationKind kind, String title, String body, Long reservationId,
        Instant createdAt, boolean read) {

    static NotificationResponse from(Notification n) {
        return new NotificationResponse(n.getId(), n.getKind(), n.getTitle(), n.getBody(), n.getReservationId(),
                n.getCreatedAt(), n.getReadAt() != null);
    }
}
