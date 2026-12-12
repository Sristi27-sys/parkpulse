package com.parkpulse.garage;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.support.PostgresIntegrationTest;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.jdbc.core.JdbcTemplate;

/** The migrations apply cleanly and the seed data has the shape the frontend relies on. */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class FlywayMigrationIT extends PostgresIntegrationTest {

    @Autowired
    private Flyway flyway;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void schemaAndSeedMigrationsAreApplied() {
        List<String> applied = java.util.Arrays.stream(flyway.info().applied())
                .map(m -> m.getVersion().getVersion())
                .toList();
        assertThat(applied).contains("1", "2", "3");
    }

    @Test
    void seededHistoryAlternatesArrivalsAndDeparturesForEverySpace() {
        assertThat(count("select count(*) from occupancy_event")).isGreaterThan(1000);
        assertThat(count("""
                select count(*) from (
                    select type, lag(type) over (partition by space_id order by occurred_at, id) as previous
                    from occupancy_event
                ) t
                where type = previous
                """)).isZero();
    }

    @Test
    void replayingEventsReproducesWhichSpacesAreOccupied() {
        assertThat(count("""
                select count(*) from space s
                left join lateral (
                    select e.type from occupancy_event e where e.space_id = s.id
                    order by e.occurred_at desc, e.id desc limit 1
                ) last_event on true
                where (s.status = 'OCCUPIED') <> (coalesce(last_event.type, 'LEFT') = 'ARRIVED')
                """)).isZero();
    }

    @Test
    void seedHasThreeGaragesWithFiveLevelsOfSixtySpaces() {
        assertThat(jdbc.queryForList("select city from garage order by id", String.class))
                .containsExactly("Noida", "Gurugram", "New Delhi");
        assertThat(jdbc.queryForList("select count(*) from space group by level_id", Long.class))
                .containsExactly(60L, 60L, 60L, 60L, 60L);
        assertThat(count("select count(*) from garage where latitude between 28 and 29 "
                + "and longitude between 76.5 and 77.5")).isEqualTo(3);
        assertThat(count("select count(*) from parking_rate")).isEqualTo(9);
    }

    @Test
    void seedHasEvAndAccessibleSpacesOnEveryLevel() {
        // 3 per level, but Cyber Hub has 5
        assertThat(count("select count(*) from space where type = 'EV'")).isEqualTo(17);
        assertThat(count("select count(*) from space where type = 'ACCESSIBLE'")).isEqualTo(10);
    }

    @Test
    void seedSpacesFitInsideTheirLevelAndDoNotOverlap() {
        assertThat(count("""
                select count(*) from space s join level l on l.id = s.level_id
                where s.x < 0 or s.y < 0 or s.x + s.w > l.width or s.y + s.h > l.height
                """)).isZero();
        assertThat(count("""
                select count(*) from space a join space b
                  on a.level_id = b.level_id and a.id < b.id
                 and a.x < b.x + b.w and b.x < a.x + a.w
                 and a.y < b.y + b.h and b.y < a.y + a.h
                """)).isZero();
    }

    @Test
    void onlyOneActiveReservationPerSpaceIsAllowedByTheDatabase() {
        assertThat(count("""
                select count(*) from pg_indexes
                where tablename = 'reservation' and indexname = 'uq_reservation_active_space'
                """)).isEqualTo(1);
    }

    private long count(String sql) {
        Long value = jdbc.queryForObject(sql, Long.class);
        return value == null ? 0 : value;
    }
}
