package com.parkpulse.reservation;

import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Expires reservations past {@code expires_at} and frees their spaces, one transaction each. */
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
