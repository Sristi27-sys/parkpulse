package com.parkpulse.support;

import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Supplies the PostgreSQL database for integration tests.
 *
 * <p>By default it starts one {@code postgres:16-alpine} Testcontainer shared by every test class
 * (this is what CI does). On a machine without Docker, set {@code PARKPULSE_TEST_DB_URL} (and
 * optionally {@code PARKPULSE_TEST_DB_USER} / {@code PARKPULSE_TEST_DB_PASSWORD}) to run the same
 * tests against an existing, empty PostgreSQL 16 database instead.
 */
public final class TestDatabase {

    private static final String EXTERNAL_URL = System.getenv("PARKPULSE_TEST_DB_URL");

    private static PostgreSQLContainer<?> container;

    private TestDatabase() {
    }

    public static synchronized void register(DynamicPropertyRegistry registry) {
        if (EXTERNAL_URL != null && !EXTERNAL_URL.isBlank()) {
            registry.add("spring.datasource.url", () -> EXTERNAL_URL);
            registry.add("spring.datasource.username", () -> env("PARKPULSE_TEST_DB_USER", "parkpulse"));
            registry.add("spring.datasource.password", () -> env("PARKPULSE_TEST_DB_PASSWORD", "parkpulse"));
            return;
        }
        if (container == null) {
            container = new PostgreSQLContainer<>("postgres:16-alpine").withDatabaseName("parkpulse");
            container.start(); // stopped by Testcontainers' Ryuk when the JVM exits
        }
        registry.add("spring.datasource.url", container::getJdbcUrl);
        registry.add("spring.datasource.username", container::getUsername);
        registry.add("spring.datasource.password", container::getPassword);
    }

    private static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }
}
