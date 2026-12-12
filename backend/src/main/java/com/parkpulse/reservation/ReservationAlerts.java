package com.parkpulse.reservation;

import com.parkpulse.config.AppProperties;
import com.parkpulse.notification.NotificationKind;
import com.parkpulse.notification.NotificationService;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tells signed-in drivers what happened to their booking: the hold started, ends soon, expired, or
 * moved to another space. Guests have no account to notify, so they are skipped.
 */
@Component
public class ReservationAlerts {

    /** How long before a hold ends the driver is warned. */
    public static final Duration WARN_BEFORE = Duration.ofMinutes(2);

    private final ReservationRepository reservations;
    private final NotificationService notifications;
    private final DateTimeFormatter time;

    public ReservationAlerts(ReservationRepository reservations, NotificationService notifications,
            AppProperties properties) {
        this.reservations = reservations;
        this.notifications = notifications;
        this.time = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH).withZone(properties.timezone());
    }

    @Transactional
    public void holdChanged(Long reservationId, ReservationService.HoldOutcome outcome) {
        Reservation r = find(reservationId);
        if (r.getUserId() == null) {
            return;
        }
        String code = r.getSpace().getCode();
        switch (outcome) {
            case HELD -> notifications.send(r.getUserId(), NotificationKind.HELD,
                    "Space " + code + " is held for you",
                    "Your booking has started. Check in before " + time.format(r.getExpiresAt())
                            + " or the space is released.",
                    r.getId());
            case MOVED -> notifications.send(r.getUserId(), NotificationKind.MOVED,
                    "Your booking moved to " + code,
                    "A car was parked in " + r.getMovedFromCode() + ", so we held " + code
                            + " instead (same type, nearest free). Check in before "
                            + time.format(r.getExpiresAt()) + ".",
                    r.getId());
            default -> {
                // still waiting for a space, or no longer scheduled: nothing to tell
            }
        }
    }

    @Transactional(readOnly = true)
    public List<Long> idsToWarn(Instant now) {
        return reservations.findIdsToWarn(now, now.plus(WARN_BEFORE));
    }

    @Transactional
    public void warnExpiring(Long reservationId, Instant now) {
        Reservation r = find(reservationId);
        if (r.getUserId() == null || r.getStatus() != ReservationStatus.ACTIVE) {
            return;
        }
        r.markExpiryWarned(now);
        long minutes = Math.max(1, Duration.between(now, r.getExpiresAt()).toSeconds() / 60 + 1);
        notifications.send(r.getUserId(), NotificationKind.EXPIRING,
                "Hold on " + r.getSpace().getCode() + " ends in " + minutes + (minutes == 1 ? " minute" : " minutes"),
                "Arrive and check in before " + time.format(r.getExpiresAt()) + ", or the space is released.",
                r.getId());
    }

    @Transactional
    public void expired(Long reservationId) {
        Reservation r = find(reservationId);
        if (r.getUserId() == null) {
            return;
        }
        notifications.send(r.getUserId(), NotificationKind.EXPIRED,
                "Hold on " + r.getSpace().getCode() + " expired",
                "The car did not arrive by " + time.format(r.getExpiresAt())
                        + ", so the space was released. Book again from the live map.",
                r.getId());
    }

    private Reservation find(Long id) {
        return reservations.findById(id).orElseThrow();
    }
}
