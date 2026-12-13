package com.parkpulse.garage;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OccupancyEventRepository extends JpaRepository<OccupancyEvent, Long> {

    /** Events of one garage in [from, to), oldest first, with the level each happened on. */
    @Query("""
            select e.space.level.id as levelId, e.type as type, e.occurredAt as occurredAt
            from OccupancyEvent e
            where e.space.level.garage.id = :garageId
              and e.occurredAt >= :from and e.occurredAt < :to
            order by e.occurredAt, e.id
            """)
    List<LevelEventRow> findGarageEvents(
            @Param("garageId") Long garageId, @Param("from") Instant from, @Param("to") Instant to);

    /**
     * Occupied spaces per level at an instant: spaces whose latest event before {@code at} is ARRIVED.
     * Levels with none are absent.
     */
    @Query(nativeQuery = true, value = """
            select s.level_id as levelId, count(*) as occupied
            from space s
            join level l on l.id = s.level_id
            join lateral (
                select e.type from occupancy_event e
                where e.space_id = s.id and e.occurred_at < :at
                order by e.occurred_at desc, e.id desc
                limit 1
            ) last_event on true
            where l.garage_id = :garageId and last_event.type = 'ARRIVED'
            group by s.level_id
            """)
    List<LevelOccupiedRow> countOccupiedAt(@Param("garageId") Long garageId, @Param("at") Instant at);

    /** Garage-local dates (YYYY-MM-DD) in [from, to) on which the garage saw any sensor event. */
    @Query(nativeQuery = true, value = """
            select distinct to_char(e.occurred_at at time zone :zone, 'YYYY-MM-DD')
            from occupancy_event e
            join space s on s.id = e.space_id
            join level l on l.id = s.level_id
            where l.garage_id = :garageId and e.occurred_at >= :from and e.occurred_at < :to
            """)
    List<String> daysWithEvents(@Param("garageId") Long garageId, @Param("from") Instant from,
            @Param("to") Instant to, @Param("zone") String zone);

    interface LevelEventRow {
        Long getLevelId();

        OccupancyEventType getType();

        Instant getOccurredAt();
    }

    interface LevelOccupiedRow {
        Long getLevelId();

        long getOccupied();
    }
}
