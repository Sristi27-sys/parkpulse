package com.parkpulse.reservation;

import com.parkpulse.pass.MonthlyPass;
import com.parkpulse.pass.PassService;
import com.parkpulse.monitoring.ParkPulseMetrics;
import com.parkpulse.account.Caller;
import com.parkpulse.billing.DemandPricingService;
import com.parkpulse.billing.DemandPricingService.Demand;
import com.parkpulse.billing.PaymentMethod;
import com.parkpulse.billing.Pricing;
import com.parkpulse.billing.RateRepository;
import com.parkpulse.common.ConflictException;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.common.ForbiddenException;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.OccupancyEventType;
import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.garage.SpaceStatusRecorder;
import com.parkpulse.reservation.ReservationDtos.BookingSlot;
import com.parkpulse.reservation.ReservationDtos.CreateReservationRequest;
import com.parkpulse.reservation.ReservationDtos.Quote;
import com.parkpulse.reservation.ReservationDtos.Receipt;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reservation rules.
 *
 * <p>A reservation for now holds its space straight away (ACTIVE, space RESERVED). One for a later
 * slot is SCHEDULED: nothing is held until {@link #HOLD_LEAD} before it starts, when
 * {@link #holdScheduled} reserves the space, or the nearest suitable free one if a car is parked
 * there by then.
 *
 * <p>Double booking is prevented twice over. Holding a space flips it FREE to RESERVED under its
 * optimistic lock, so of two racing requests one fails with an
 * {@code OptimisticLockingFailureException} (409). And a database exclusion constraint forbids two
 * live bookings of one space with overlapping time slots; the service checks it first only to say
 * which slot is in the way.
 */
@Service
public class ReservationService {

    /** How long before its slot a scheduled booking starts holding its space. */
    public static final Duration HOLD_LEAD = Duration.ofMinutes(10);
    /** How far ahead a slot can be booked. */
    public static final Duration MAX_AHEAD = Duration.ofDays(7);
    /** A start time this far in the past is clock skew, not a mistake: it means "now". */
    static final Duration PAST_TOLERANCE = Duration.ofMinutes(2);

    private static final List<ReservationStatus> LIVE = List.of(ReservationStatus.SCHEDULED, ReservationStatus.ACTIVE);

    private final ReservationRepository reservations;
    private final SpaceRepository spaces;
    private final SpaceStatusRecorder recorder;
    private final RateRepository rates;
    private final DemandPricingService demand;
    private final ParkPulseMetrics metrics;
    private final PassService passes;
    private final Clock clock;
    private final DateTimeFormatter slotFormat;
    private final DateTimeFormatter receiptDate;

    public ReservationService(ReservationRepository reservations, SpaceRepository spaces,
            SpaceStatusRecorder recorder, RateRepository rates, DemandPricingService demand, ParkPulseMetrics metrics,
            PassService passes, Clock clock, AppProperties properties) {
        this.reservations = reservations;
        this.passes = passes;
        this.metrics = metrics;
        this.demand = demand;
        this.spaces = spaces;
        this.recorder = recorder;
        this.rates = rates;
        this.clock = clock;
        ZoneId zone = properties.timezone();
        this.slotFormat = DateTimeFormatter.ofPattern("d MMM HH:mm", Locale.ENGLISH).withZone(zone);
        this.receiptDate = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(zone);
    }

    @Transactional
    public ReservationResponse reserve(CreateReservationRequest request) {
        return reserve(request, null);
    }

    /** Reserves for a guest ({@code caller} null) or links the reservation to the signed-in user. */
    @Transactional
    public ReservationResponse reserve(CreateReservationRequest request, @Nullable Caller caller) {
        Space space = spaces.findById(request.spaceId())
                .orElseThrow(() -> new NotFoundException("Space", request.spaceId()));
        Instant now = clock.instant();
        Instant startsAt = startOf(request, now);
        Instant expiresAt = startsAt.plus(Duration.ofMinutes(request.minutes()));
        boolean holdNow = !startsAt.isAfter(now.plus(HOLD_LEAD));
        if (holdNow && space.getStatus() != SpaceStatus.FREE) {
            throw new ConflictException("Space " + space.getCode() + " is " + space.getStatus() + ", not FREE");
        }
        checkSlotIsFree(space, startsAt, expiresAt, -1L);
        if (holdNow) {
            recorder.change(space, SpaceStatus.RESERVED, now, null);
        }
        Reservation reservation = new Reservation(
                space,
                request.driverName().strip(),
                ReservationDtos.normalisePlate(request.plate()),
                startsAt,
                expiresAt,
                caller == null ? null : caller.userId(),
                holdNow ? ReservationStatus.ACTIVE : ReservationStatus.SCHEDULED);
        Quote price = priceOf(space, startsAt, request.minutes(), request.plate());
        reservation.setPrice(price.amountPaise());
        Reservation saved = reservations.saveAndFlush(reservation);
        if (price.passNumber() != null) {
            // Covered by a monthly pass: nothing to pay, and the receipt says so.
            saved.pay(PaymentMethod.PASS, now, receiptNumber(saved, now));
        }
        metrics.booked(space.getLevel().getGarage().getId(), !holdNow, price.demandTier());
        return ReservationResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<ReservationResponse> findByPlate(String plate) {
        return reservations.findByPlateNewestFirst(ReservationDtos.normalisePlate(plate)).stream()
                .map(ReservationResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ReservationResponse> findMine(Long userId) {
        return reservations.findByUserNewestFirst(userId).stream()
                .map(ReservationResponse::from)
                .toList();
    }

    /** The space's booked slots from now on (no driver details), so a client can pick a free one. */
    @Transactional(readOnly = true)
    public List<BookingSlot> upcomingSlots(Long spaceId) {
        if (!spaces.existsById(spaceId)) {
            throw new NotFoundException("Space", spaceId);
        }
        return reservations.findLiveBySpaceEndingAfter(spaceId, clock.instant()).stream()
                .map(r -> new BookingSlot(r.getStartsAt(), r.getExpiresAt(), r.getStatus()))
                .toList();
    }

    @Transactional
    public void cancel(Long reservationId) {
        cancel(reservationId, null);
    }

    /** Cancels a SCHEDULED or ACTIVE booking, refunding it if paid (see {@link #checkCanManage}). */
    @Transactional
    public void cancel(Long reservationId, @Nullable Caller caller) {
        Reservation reservation = find(reservationId);
        checkCanManage(reservation, caller, "cancel");
        boolean held = reservation.getStatus() == ReservationStatus.ACTIVE;
        reservation.cancel();
        reservation.refundIfPaid();
        if (held) {
            release(reservation.getSpace(), clock.instant());
        }
    }

    // ---- QR pass check-in ----------------------------------------------------------------------

    @Transactional(readOnly = true)
    public ReservationResponse findByCheckInCode(String code) {
        return ReservationResponse.from(byCode(code));
    }

    /**
     * The driver scanned their pass at the garage: the car has arrived. A scheduled booking can check
     * in from {@link #HOLD_LEAD} before its slot (its space is held first); an earlier or finished
     * one cannot.
     */
    @Transactional
    public ReservationResponse checkIn(String code) {
        Reservation reservation = byCode(code);
        Instant now = clock.instant();
        if (reservation.getStatus() == ReservationStatus.SCHEDULED) {
            if (reservation.getStartsAt().isAfter(now.plus(HOLD_LEAD))) {
                throw new ConflictException("Too early: your slot starts at "
                        + slotFormat.format(reservation.getStartsAt())
                        + ". You can check in from 10 minutes before.");
            }
            if (holdScheduled(reservation.getId(), now) == HoldOutcome.WAITING) {
                throw new ConflictException("Every space is taken right now. Please wait a moment and try again.");
            }
        }
        switch (reservation.getStatus()) {
            case ACTIVE -> { }
            case FULFILLED -> throw new ConflictException("This pass has already been used to check in.");
            default -> throw new ConflictException("This reservation is "
                    + reservation.getStatus().name().toLowerCase(Locale.ROOT) + ", so its pass no longer works.");
        }
        fulfil(reservation.getId(), now);
        return ReservationResponse.from(reservation);
    }

    private Reservation byCode(String code) {
        return reservations.findByCheckInCode(CheckInCodes.normalise(code))
                .orElseThrow(() -> new NotFoundException("No reservation has the check-in code " + code));
    }

    // ---- pricing and the simulated checkout ---------------------------------------------------

    @Transactional(readOnly = true)
    public Quote quote(Long spaceId, int minutes, @Nullable Instant startsAt, @Nullable String plate) {
        if (minutes < 15 || minutes > 120) {
            throw new FieldValidationException("minutes", "must be between 15 and 120");
        }
        Space space = spaces.findById(spaceId).orElseThrow(() -> new NotFoundException("Space", spaceId));
        Instant now = clock.instant();
        return priceOf(space, startsAt == null || startsAt.isBefore(now) ? now : startsAt, minutes,
                plate == null || plate.isBlank() ? null : plate);
    }

    /** The base rate moved by demand when the booking starts; quotes and bookings share this. */
    private Quote priceOf(Space space, Instant startsAt, int minutes, @Nullable String plate) {
        int base = rateOf(space);
        Long garageId = space.getLevel().getGarage().getId();
        Demand d = demand.demandAt(garageId, startsAt);
        int perHour = Pricing.adjust(base, d.adjustment().percent());
        String pass = plate == null ? null
                : passes.covering(garageId, plate, startsAt).map(MonthlyPass::passNumber).orElse(null);
        return new Quote(space.getId(), space.getType(), minutes, perHour,
                pass == null ? Pricing.amountFor(perHour, minutes) : 0, base, d.adjustment().tier(),
                d.adjustment().percent(), d.percent(), pass);
    }

    private String receiptNumber(Reservation reservation, Instant at) {
        return "PP-" + receiptDate.format(at) + "-" + String.format("%06d", reservation.getId());
    }

    /**
     * Simulated payment: always succeeds and issues a receipt number. No payment details are
     * collected or sent anywhere.
     */
    @Transactional
    public ReservationResponse pay(Long reservationId, PaymentMethod method, @Nullable Caller caller) {
        Reservation reservation = find(reservationId);
        checkCanManage(reservation, caller, "pay for");
        if (method == PaymentMethod.PASS) {
            throw new FieldValidationException("method", "must be UPI, CARD or WALLET");
        }
        Instant now = clock.instant();
        reservation.pay(method, now, receiptNumber(reservation, now));
        metrics.paid(reservation.getSpace().getLevel().getGarage().getId(), method, reservation.getAmountPaise());
        return ReservationResponse.from(reservation);
    }

    @Transactional(readOnly = true)
    public Receipt receipt(Long reservationId, @Nullable Caller caller) {
        Reservation r = find(reservationId);
        checkCanManage(r, caller, "see the receipt of");
        if (r.getReceiptNumber() == null) {
            throw new NotFoundException("No receipt yet: reservation " + reservationId + " is not paid");
        }
        Space space = r.getSpace();
        int minutes = (int) Duration.between(r.getStartsAt(), r.getExpiresAt()).toMinutes();
        return new Receipt(r.getReceiptNumber(), r.getId(), r.getPaidAt(), r.getPaymentMethod(),
                r.getPaymentStatus(), space.getLevel().getGarage().getName(), space.getLevel().getGarage().getCity(),
                space.getCode(), space.getType(), r.getDriverName(), r.getPlate(), r.getStartsAt(),
                r.getExpiresAt(), minutes, r.getAmountPaise(), Pricing.gstIn(r.getAmountPaise()),
                Pricing.GST_PERCENT);
    }

    private int rateOf(Space space) {
        Long garageId = space.getLevel().getGarage().getId();
        return rates.paisePerHour(garageId, space.getType())
                .orElseThrow(() -> new ConflictException("No rate is set for " + space.getType()
                        + " spaces in this garage."));
    }

    /**
     * A guest reservation can be managed by anyone who has its id (as before accounts existed);
     * one made while signed in only by its owner or an admin.
     */
    private static void checkCanManage(Reservation reservation, @Nullable Caller caller, String verb) {
        Long owner = reservation.getUserId();
        if (owner != null && (caller == null || !(caller.admin() || owner.equals(caller.userId())))) {
            throw new ForbiddenException("Only the account that made reservation " + reservation.getId()
                    + " can " + verb + " it.");
        }
    }

    /** The car holding the reservation has arrived: the reservation is FULFILLED and the space OCCUPIED. */
    @Transactional
    public void fulfil(Long reservationId, Instant at) {
        Reservation reservation = find(reservationId);
        reservation.fulfil();
        Space space = reservation.getSpace();
        if (space.getStatus() != SpaceStatus.RESERVED) {
            throw new ConflictException("Space " + space.getCode() + " is " + space.getStatus() + ", not RESERVED");
        }
        recorder.change(space, SpaceStatus.OCCUPIED, at, OccupancyEventType.ARRIVED);
    }

    @Transactional(readOnly = true)
    public List<Long> idsDueToExpire(Instant now) {
        return reservations.findIdsDueToExpire(LIVE, now);
    }

    /** ACTIVE reservations whose slot started at or before {@code startedBy}, i.e. whose car could be here. */
    @Transactional(readOnly = true)
    public List<Long> activeIdsStartedBy(Instant startedBy) {
        return reservations.findIdsByStatusStartedBy(ReservationStatus.ACTIVE, startedBy);
    }

    @Transactional(readOnly = true)
    public List<Long> idsDueToHold(Instant now) {
        return reservations.findScheduledIdsStartingBy(now.plus(HOLD_LEAD));
    }

    /** @return true if the reservation was held and its space has now been released */
    @Transactional
    public boolean expire(Long reservationId, Instant now) {
        Reservation reservation = find(reservationId);
        if (reservation.getExpiresAt().isAfter(now)) {
            return false; // clock skew: not due yet
        }
        boolean held = reservation.getStatus() == ReservationStatus.ACTIVE;
        reservation.expire();
        if (held) {
            release(reservation.getSpace(), now);
        }
        return held;
    }

    /**
     * Starts holding a scheduled booking's space. If a car is parked there (or the space is held for
     * someone else), the booking moves to the best free space whose slot is open. With none free,
     * it stays SCHEDULED and the next run tries again, until it expires.
     *
     * @return the outcome, for logging and tests
     */
    @Transactional
    public HoldOutcome holdScheduled(Long reservationId, Instant now) {
        Reservation reservation = find(reservationId);
        if (reservation.getStatus() != ReservationStatus.SCHEDULED) {
            return HoldOutcome.NOT_SCHEDULED;
        }
        Space space = reservation.getSpace();
        if (space.getStatus() == SpaceStatus.FREE) {
            recorder.change(space, SpaceStatus.RESERVED, now, null);
            reservation.activate();
            return HoldOutcome.HELD;
        }
        Optional<Space> alternative = alternativeFor(reservation);
        if (alternative.isEmpty()) {
            return HoldOutcome.WAITING;
        }
        reservation.relocateTo(alternative.get());
        recorder.change(alternative.get(), SpaceStatus.RESERVED, now, null);
        reservation.activate();
        reservations.flush();
        return HoldOutcome.MOVED;
    }

    public enum HoldOutcome { HELD, MOVED, WAITING, NOT_SCHEDULED }

    private Optional<Space> alternativeFor(Reservation reservation) {
        Space original = reservation.getSpace();
        List<Space> free = spaces.findByGarageAndStatus(original.getLevel().getGarage().getId(), SpaceStatus.FREE);
        return AlternativeSpaces.rank(original, free).stream()
                .filter(s -> reservations.findLiveOverlapping(
                        s.getId(), reservation.getStartsAt(), reservation.getExpiresAt(), reservation.getId())
                        .isEmpty())
                .findFirst();
    }

    private Instant startOf(CreateReservationRequest request, Instant now) {
        Instant requested = request.startsAt();
        if (requested == null || !requested.isAfter(now)) {
            if (requested != null && requested.isBefore(now.minus(PAST_TOLERANCE))) {
                throw new FieldValidationException("startsAt", "must not be in the past");
            }
            return now;
        }
        if (requested.isAfter(now.plus(MAX_AHEAD))) {
            throw new FieldValidationException("startsAt", "can be at most 7 days ahead");
        }
        return requested;
    }

    private void checkSlotIsFree(Space space, Instant from, Instant to, Long excludeId) {
        List<Reservation> clashes = reservations.findLiveOverlapping(space.getId(), from, to, excludeId);
        if (!clashes.isEmpty()) {
            Reservation first = clashes.get(0);
            throw new ConflictException("Space " + space.getCode() + " is already booked from "
                    + slotFormat.format(first.getStartsAt()) + " to " + slotFormat.format(first.getExpiresAt())
                    + ". Pick another time or space.");
        }
    }

    private void release(Space space, Instant at) {
        if (space.getStatus() == SpaceStatus.RESERVED) {
            recorder.change(space, SpaceStatus.FREE, at, null);
        }
    }

    private Reservation find(Long id) {
        return reservations.findById(id).orElseThrow(() -> new NotFoundException("Reservation", id));
    }
}
