package com.parkpulse.support;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Base class for tests that need a real PostgreSQL database (see {@link TestDatabase}).
 * The simulator is off so it cannot change spaces underneath a test.
 */
public abstract class PostgresIntegrationTest {

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        TestDatabase.register(registry);
        registry.add("app.simulator.enabled", () -> "false");
        // Tests fire many writes from 127.0.0.1; RateLimitIT turns limiting back on.
        registry.add("app.rate-limit.enabled", () -> "false");
        // Prices in most tests are the plain rate; DemandPricingIT turns demand pricing back on.
        registry.add("app.pricing.demand-enabled", () -> "false");
    }

    /** Removes reservations made by tests and frees the spaces they held. */
    protected static void resetBookings(JdbcTemplate jdbc) {
        jdbc.update("delete from reservation");
        jdbc.update("update space set status = 'FREE', version = version + 1 where status = 'RESERVED'");
    }

    /** A FREE space id that no other test in the same run has touched recently. */
    protected static long freeSpaceId(JdbcTemplate jdbc, int offset) {
        Long id = jdbc.queryForObject(
                "select id from space where status = 'FREE' order by id limit 1 offset ?", Long.class, offset);
        if (id == null) {
            throw new IllegalStateException("no free space in the test database");
        }
        return id;
    }
}
