package com.parkpulse.reservation;

import com.parkpulse.account.Caller;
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
    private final Clock clock;
    private final DateTimeFormatter slotFormat;

    public ReservationService(ReservationRepository reservations, SpaceRepository spaces,
            SpaceStatusRecorder recorder, Clock clock, AppProperties properties) {
        this.reservations = reservations;
        this.spaces = spaces;
        this.recorder = recorder;
        this.clock = clock;
        ZoneId zone = properties.timezone();
        this.slotFormat = DateTimeFormatter.ofPattern("d MMM HH:mm", Locale.ENGLISH).withZone(zone);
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
        Reservation reservation = reservations.saveAndFlush(new Reservation(
                space,
                request.driverName().strip(),
                ReservationDtos.normalisePlate(request.plate()),
                startsAt,
                expiresAt,
                caller == null ? null : caller.userId(),
                holdNow ? ReservationStatus.ACTIVE : ReservationStatus.SCHEDULED));
        return ReservationResponse.from(reservation);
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

    /**
     * A guest reservation can be cancelled by anyone who has its id (as before accounts existed);
     * one made while signed in only by its owner or an admin.
     */
    @Transactional
    public void cancel(Long reservationId, @Nullable Caller caller) {
        Reservation reservation = find(reservationId);
        Long owner = reservation.getUserId();
        if (owner != null && (caller == null || !(caller.admin() || owner.equals(caller.userId())))) {
            throw new ForbiddenException("Only the account that made reservation " + reservationId
                    + " can cancel it.");
        }
        boolean held = reservation.getStatus() == ReservationStatus.ACTIVE;
        reservation.cancel();
        if (held) {
            release(reservation.getSpace(), clock.instant());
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

    @Transactional
    public void expire(Long reservationId, Instant now) {
        Reservation reservation = find(reservationId);
        if (reservation.getExpiresAt().isAfter(now)) {
            return; // clock skew: not due yet
        }
        boolean held = reservation.getStatus() == ReservationStatus.ACTIVE;
        reservation.expire();
        if (held) {
            release(reservation.getSpace(), now);
        }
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
