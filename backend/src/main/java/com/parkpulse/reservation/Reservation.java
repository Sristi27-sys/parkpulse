package com.parkpulse.reservation;

import com.parkpulse.common.ConflictException;
import com.parkpulse.garage.Space;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import org.springframework.lang.Nullable;

/**
 * A driver's booking of a space from {@code startsAt} until {@code expiresAt}. SCHEDULED bookings
 * become ACTIVE shortly before they start; only SCHEDULED and ACTIVE ones can change state.
 */
@Entity
@Table(name = "reservation")
public class Reservation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "space_id", nullable = false)
    private Space space;

    @Column(name = "driver_name", nullable = false, length = 80)
    private String driverName;

    @Column(nullable = false, length = 16)
    private String plate;

    @Column(name = "starts_at", nullable = false)
    private Instant startsAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private ReservationStatus status = ReservationStatus.ACTIVE;

    /** The signed-in user who made it; null for a guest reservation. */
    @Nullable
    @Column(name = "user_id")
    private Long userId;

    /** Where the booking was before it had to move because its space was taken. */
    @Nullable
    @Column(name = "moved_from_code", length = 20)
    private String movedFromCode;

    protected Reservation() {
    }

    public Reservation(Space space, String driverName, String plate, Instant startsAt, Instant expiresAt) {
        this(space, driverName, plate, startsAt, expiresAt, null);
    }

    public Reservation(Space space, String driverName, String plate, Instant startsAt, Instant expiresAt,
            @Nullable Long userId) {
        this(space, driverName, plate, startsAt, expiresAt, userId, ReservationStatus.ACTIVE);
    }

    /** {@code status} is ACTIVE when the space is held right away, SCHEDULED for a later slot. */
    public Reservation(Space space, String driverName, String plate, Instant startsAt, Instant expiresAt,
            @Nullable Long userId, ReservationStatus status) {
        if (!status.isLive()) {
            throw new IllegalArgumentException("A new reservation is SCHEDULED or ACTIVE, not " + status);
        }
        this.status = status;
        this.userId = userId;
        this.space = space;
        this.driverName = driverName;
        this.plate = plate;
        this.startsAt = startsAt;
        this.expiresAt = expiresAt;
    }

    public void cancel() {
        transition(ReservationStatus.CANCELLED, ReservationStatus.SCHEDULED, ReservationStatus.ACTIVE);
    }

    public void expire() {
        transition(ReservationStatus.EXPIRED, ReservationStatus.SCHEDULED, ReservationStatus.ACTIVE);
    }

    public void fulfil() {
        transition(ReservationStatus.FULFILLED, ReservationStatus.ACTIVE);
    }

    /** The slot is about to start: from now on the space is held. */
    public void activate() {
        transition(ReservationStatus.ACTIVE, ReservationStatus.SCHEDULED);
    }

    /** Its space was taken before the slot started: book {@code other} instead. */
    public void relocateTo(Space other) {
        if (status != ReservationStatus.SCHEDULED) {
            throw new ConflictException("Reservation " + id + " is " + status + "; only SCHEDULED ones move");
        }
        if (movedFromCode == null) {
            movedFromCode = space.getCode();
        }
        space = other;
    }

    private void transition(ReservationStatus target, ReservationStatus... allowedFrom) {
        for (ReservationStatus from : allowedFrom) {
            if (status == from) {
                status = target;
                return;
            }
        }
        throw new ConflictException("Reservation " + id + " is already " + status);
    }

    public Long getId() {
        return id;
    }

    public Space getSpace() {
        return space;
    }

    public String getDriverName() {
        return driverName;
    }

    public String getPlate() {
        return plate;
    }

    public Instant getStartsAt() {
        return startsAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public ReservationStatus getStatus() {
        return status;
    }

    @Nullable
    public Long getUserId() {
        return userId;
    }

    @Nullable
    public String getMovedFromCode() {
        return movedFromCode;
    }
}
