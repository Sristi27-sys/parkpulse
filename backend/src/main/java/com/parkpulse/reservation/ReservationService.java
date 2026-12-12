package com.parkpulse.reservation;

import com.parkpulse.account.Caller;
import com.parkpulse.common.ConflictException;
import com.parkpulse.common.ForbiddenException;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.garage.OccupancyEventType;
import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.garage.SpaceStatusRecorder;
import com.parkpulse.reservation.ReservationDtos.CreateReservationRequest;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reservation rules.
 *
 * <p>Double booking is prevented by the space's optimistic lock: two requests that both saw the
 * space FREE race to flip it to RESERVED, and the loser's flush fails with an
 * {@code OptimisticLockingFailureException}, which the API maps to 409 Conflict. A partial unique
 * index (one ACTIVE reservation per space) backs this up in the database.
 */
@Service
public class ReservationService {

    private final ReservationRepository reservations;
    private final SpaceRepository spaces;
    private final SpaceStatusRecorder recorder;
    private final Clock clock;

    public ReservationService(
            ReservationRepository reservations, SpaceRepository spaces, SpaceStatusRecorder recorder, Clock clock) {
        this.reservations = reservations;
        this.spaces = spaces;
        this.recorder = recorder;
        this.clock = clock;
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
        if (space.getStatus() != SpaceStatus.FREE) {
            throw new ConflictException("Space " + space.getCode() + " is " + space.getStatus() + ", not FREE");
        }
        Instant now = clock.instant();
        recorder.change(space, SpaceStatus.RESERVED, now, null);
        Reservation reservation = reservations.save(new Reservation(
                space,
                request.driverName().strip(),
                ReservationDtos.normalisePlate(request.plate()),
                now,
                now.plus(Duration.ofMinutes(request.minutes())),
                caller == null ? null : caller.userId()));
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
        reservation.cancel();
        release(reservation.getSpace(), clock.instant());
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
        return reservations.findIdsDueToExpire(ReservationStatus.ACTIVE, now);
    }

    /** ACTIVE reservations made at or before {@code startedBy}, i.e. whose car could have arrived by now. */
    @Transactional(readOnly = true)
    public List<Long> activeIdsStartedBy(Instant startedBy) {
        return reservations.findIdsByStatusStartedBy(ReservationStatus.ACTIVE, startedBy);
    }

    @Transactional
    public void expire(Long reservationId, Instant now) {
        Reservation reservation = find(reservationId);
        if (reservation.getExpiresAt().isAfter(now)) {
            return; // extended or clock skew: not due yet
        }
        reservation.expire();
        release(reservation.getSpace(), now);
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
