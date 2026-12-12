package com.parkpulse.reservation;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReservationRepository extends JpaRepository<Reservation, Long> {

    @Query("""
            select r from Reservation r join fetch r.space
            where r.plate = :plate
            order by r.startsAt desc
            """)
    List<Reservation> findByPlateNewestFirst(@Param("plate") String plate);

    @Query("""
            select r from Reservation r join fetch r.space
            where r.userId = :userId
            order by r.startsAt desc
            """)
    List<Reservation> findByUserNewestFirst(@Param("userId") Long userId);

    @Query("select r.id from Reservation r where r.status = :status and r.startsAt <= :startedBy")
    List<Long> findIdsByStatusStartedBy(
            @Param("status") ReservationStatus status, @Param("startedBy") Instant startedBy);

    @Query("select r.id from Reservation r where r.status in :statuses and r.expiresAt <= :now")
    List<Long> findIdsDueToExpire(
            @Param("statuses") Collection<ReservationStatus> statuses, @Param("now") Instant now);

    /** SCHEDULED bookings whose slot starts at or before {@code by}: time to hold their space. */
    @Query("""
            select r.id from Reservation r
            where r.status = com.parkpulse.reservation.ReservationStatus.SCHEDULED and r.startsAt <= :by
            order by r.startsAt
            """)
    List<Long> findScheduledIdsStartingBy(@Param("by") Instant by);

    /** Live (SCHEDULED or ACTIVE) bookings of a space that overlap [from, to), other than {@code excludeId}. */
    @Query("""
            select r from Reservation r
            where r.space.id = :spaceId
              and r.status in (com.parkpulse.reservation.ReservationStatus.SCHEDULED,
                               com.parkpulse.reservation.ReservationStatus.ACTIVE)
              and r.startsAt < :to and r.expiresAt > :from
              and r.id <> :excludeId
            order by r.startsAt
            """)
    List<Reservation> findLiveOverlapping(@Param("spaceId") Long spaceId, @Param("from") Instant from,
            @Param("to") Instant to, @Param("excludeId") Long excludeId);

    /** A space's live bookings that have not ended by {@code now}, soonest first. */
    @Query("""
            select r from Reservation r
            where r.space.id = :spaceId
              and r.status in (com.parkpulse.reservation.ReservationStatus.SCHEDULED,
                               com.parkpulse.reservation.ReservationStatus.ACTIVE)
              and r.expiresAt > :now
            order by r.startsAt
            """)
    List<Reservation> findLiveBySpaceEndingAfter(@Param("spaceId") Long spaceId, @Param("now") Instant now);

    /** Signed-in users' held reservations that end by {@code by} and have not been warned yet. */
    @Query("""
            select r.id from Reservation r
            where r.status = com.parkpulse.reservation.ReservationStatus.ACTIVE
              and r.userId is not null and r.expiryWarnedAt is null
              and r.expiresAt > :now and r.expiresAt <= :by
            """)
    List<Long> findIdsToWarn(@Param("now") Instant now, @Param("by") Instant by);

    @Query("select r from Reservation r join fetch r.space where r.checkInCode = :code")
    java.util.Optional<Reservation> findByCheckInCode(@Param("code") String code);
}
