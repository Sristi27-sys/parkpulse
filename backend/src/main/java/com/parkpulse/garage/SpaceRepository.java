package com.parkpulse.garage;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SpaceRepository extends JpaRepository<Space, Long> {

    @Query("select s from Space s where s.level.id = :levelId order by s.code")
    List<Space> findByLevelIdOrderByCode(@Param("levelId") Long levelId);

    @Query("select s.id from Space s where s.status = :status")
    List<Long> findIdsByStatus(@Param("status") SpaceStatus status);

    long countByStatus(SpaceStatus status);

    /** Every space of a garage with the given status, with its level loaded. */
    @Query("""
            select s from Space s join fetch s.level l
            where l.garage.id = :garageId and s.status = :status
            """)
    List<Space> findByGarageAndStatus(@Param("garageId") Long garageId, @Param("status") SpaceStatus status);

    /** Number of spaces per (level, status) for one garage; statuses with no spaces are absent. */
    @Query("""
            select s.level.id as levelId, s.status as status, count(s) as total
            from Space s
            where s.level.garage.id = :garageId
            group by s.level.id, s.status
            """)
    List<StatusCountRow> countByLevelAndStatus(@Param("garageId") Long garageId);

    interface StatusCountRow {
        Long getLevelId();

        SpaceStatus getStatus();

        long getTotal();
    }
}
