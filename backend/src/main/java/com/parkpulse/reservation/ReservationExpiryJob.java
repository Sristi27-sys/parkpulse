package com.parkpulse.reservation;

import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Every few seconds: holds the spaces of scheduled bookings that are about to start (moving them if
 * their space is taken), then expires bookings past {@code expires_at} and frees their spaces. One
 * transaction per reservation, so one failure does not hold up the rest.
 */
@Component
public class ReservationExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(ReservationExpiryJob.class);

    private final ReservationService reservations;
    private final Clock clock;

    public ReservationExpiryJob(ReservationService reservations, Clock clock) {
        this.reservations = reservations;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${app.reservations.expiry-check-ms:15000}")
    public void run() {
        holdDue();
        expireDue();
    }

    public void holdDue() {
        Instant now = clock.instant();
        for (Long id : reservations.idsDueToHold(now)) {
            try {
                ReservationService.HoldOutcome outcome = reservations.holdScheduled(id, now);
                if (outcome == ReservationService.HoldOutcome.MOVED) {
                    log.info("Moved scheduled reservation {} to another space: its space was taken", id);
                }
            } catch (RuntimeException ex) {
                // e.g. lost a race for the space; the next run tries again
                log.debug("Skipped holding reservation {}: {}", id, ex.getMessage());
            }
        }
    }

    public void expireDue() {
        Instant now = clock.instant();
        for (Long id : reservations.idsDueToExpire(now)) {
            try {
                reservations.expire(id, now);
            } catch (RuntimeException ex) {
                // e.g. the car arrived at the same moment; the next run sees the new state
                log.debug("Skipped expiring reservation {}: {}", id, ex.getMessage());
            }
        }
    }
}
