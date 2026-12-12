package com.parkpulse.reservation;

import java.time.Instant;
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

    @Query("select r.id from Reservation r where r.status = :status and r.expiresAt <= :now")
    List<Long> findIdsDueToExpire(@Param("status") ReservationStatus status, @Param("now") Instant now);

    @Query("select r.id from Reservation r where r.status = :status and r.startsAt <= :startedBy")
    List<Long> findIdsByStatusStartedBy(
            @Param("status") ReservationStatus status, @Param("startedBy") Instant startedBy);
}
