package com.parkpulse.reservation;

import com.parkpulse.cluster.JobLeader;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Every few seconds: holds the spaces of scheduled bookings that are about to start (moving them if
 * their space is taken), warns drivers whose hold ends soon, then expires bookings past
 * {@code expires_at} and frees their spaces; signed-in drivers are notified of each step. One
 * transaction per reservation, so one failure does not hold up the rest. With several API copies,
 * only the {@link JobLeader} runs it, so a driver is warned once.
 */
@Component
public class ReservationExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(ReservationExpiryJob.class);

    private final ReservationService reservations;
    private final ReservationAlerts alerts;
    private final Clock clock;
    private final JobLeader leader;

    public ReservationExpiryJob(ReservationService reservations, ReservationAlerts alerts, Clock clock,
            JobLeader leader) {
        this.reservations = reservations;
        this.alerts = alerts;
        this.clock = clock;
        this.leader = leader;
    }

    @Scheduled(fixedDelayString = "${app.reservations.expiry-check-ms:15000}")
    public void run() {
        if (!leader.isLeader()) {
            return;
        }
        holdDue();
        warnExpiring();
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
                alertQuietly(() -> alerts.holdChanged(id, outcome));
            } catch (RuntimeException ex) {
                // e.g. lost a race for the space; the next run tries again
                log.debug("Skipped holding reservation {}: {}", id, ex.getMessage());
            }
        }
    }

    /** Warns signed-in drivers whose held space is released soon unless they arrive. */
    public void warnExpiring() {
        Instant now = clock.instant();
        for (Long id : alerts.idsToWarn(now)) {
            alertQuietly(() -> alerts.warnExpiring(id, now));
        }
    }

    public void expireDue() {
        Instant now = clock.instant();
        for (Long id : reservations.idsDueToExpire(now)) {
            try {
                if (reservations.expire(id, now)) {
                    alertQuietly(() -> alerts.expired(id));
                }
            } catch (RuntimeException ex) {
                // e.g. the car arrived at the same moment; the next run sees the new state
                log.debug("Skipped expiring reservation {}: {}", id, ex.getMessage());
            }
        }
    }

    /** A failed notification is logged and dropped: it must never stop holds or expiries. */
    private static void alertQuietly(Runnable alert) {
        try {
            alert.run();
        } catch (RuntimeException ex) {
            log.warn("Could not send a reservation notification: {}", ex.getMessage());
        }
    }
}
