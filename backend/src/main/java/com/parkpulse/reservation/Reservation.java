package com.parkpulse.reservation;

import com.parkpulse.billing.PaymentMethod;
import com.parkpulse.billing.PaymentStatus;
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

    /** The price, fixed at booking time, in paise including GST. */
    @Column(name = "amount_paise", nullable = false)
    private int amountPaise;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 16)
    private PaymentStatus paymentStatus = PaymentStatus.UNPAID;

    @Nullable
    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", length = 16)
    private PaymentMethod paymentMethod;

    @Nullable
    @Column(name = "paid_at")
    private Instant paidAt;

    @Nullable
    @Column(name = "receipt_number", length = 24)
    private String receiptNumber;

    /** The secret on the QR pass that lets the driver check in. */
    @Column(name = "check_in_code", nullable = false, length = 12)
    private String checkInCode = CheckInCodes.next();

    /** When the "hold ends soon" warning went out; null until then. */
    @Column(name = "expiry_warned_at")
    private Instant expiryWarnedAt;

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
    public void markExpiryWarned(Instant at) {
        this.expiryWarnedAt = at;
    }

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

    public void setPrice(int amountPaise) {
        this.amountPaise = amountPaise;
    }

    /**
     * The simulated checkout succeeded. Bookings can be paid until they end (a FULFILLED one is the
     * driver paying at the exit), not once cancelled or expired.
     */
    public void pay(PaymentMethod method, Instant at, String receiptNumber) {
        if (paymentStatus != PaymentStatus.UNPAID) {
            throw new ConflictException("Reservation " + id + " is already " + paymentStatus);
        }
        if (status == ReservationStatus.CANCELLED || status == ReservationStatus.EXPIRED) {
            throw new ConflictException("Reservation " + id + " is " + status + "; there is nothing to pay");
        }
        this.paymentStatus = PaymentStatus.PAID;
        this.paymentMethod = method;
        this.paidAt = at;
        this.receiptNumber = receiptNumber;
    }

    /** Called on cancellation: a paid booking gets its money back. */
    void refundIfPaid() {
        if (paymentStatus == PaymentStatus.PAID) {
            paymentStatus = PaymentStatus.REFUNDED;
        }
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

    public int getAmountPaise() {
        return amountPaise;
    }

    public PaymentStatus getPaymentStatus() {
        return paymentStatus;
    }

    @Nullable
    public PaymentMethod getPaymentMethod() {
        return paymentMethod;
    }

    @Nullable
    public Instant getPaidAt() {
        return paidAt;
    }

    @Nullable
    public String getReceiptNumber() {
        return receiptNumber;
    }

    public String getCheckInCode() {
        return checkInCode;
    }
}
