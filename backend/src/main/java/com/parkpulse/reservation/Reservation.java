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

/** A driver's hold on a space until {@code expiresAt}. Only ACTIVE reservations can change state. */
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

    protected Reservation() {
    }

    public Reservation(Space space, String driverName, String plate, Instant startsAt, Instant expiresAt) {
        this(space, driverName, plate, startsAt, expiresAt, null);
    }

    public Reservation(Space space, String driverName, String plate, Instant startsAt, Instant expiresAt,
            @Nullable Long userId) {
        this.userId = userId;
        this.space = space;
        this.driverName = driverName;
        this.plate = plate;
        this.startsAt = startsAt;
        this.expiresAt = expiresAt;
    }

    public void cancel() {
        moveTo(ReservationStatus.CANCELLED);
    }

    public void expire() {
        moveTo(ReservationStatus.EXPIRED);
    }

    public void fulfil() {
        moveTo(ReservationStatus.FULFILLED);
    }

    private void moveTo(ReservationStatus target) {
        if (status != ReservationStatus.ACTIVE) {
            throw new ConflictException("Reservation " + id + " is already " + status);
        }
        status = target;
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
}
