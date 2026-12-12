package com.parkpulse.reservation;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.support.PostgresIntegrationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The core guarantee: 20 drivers try to reserve the same free space at the same instant and
 * exactly one of them gets it. Everyone else gets 409 Conflict.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DoubleBookingIT extends PostgresIntegrationTest {

    private static final int DRIVERS = 20;

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @AfterEach
    void cleanUp() {
        resetBookings(jdbc);
    }

    @Test
    void twentyParallelReservationsForOneSpaceExactlyOneWins() throws Exception {
        long spaceId = freeSpaceId(jdbc, 0);
        CountDownLatch startingGun = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(DRIVERS);
        try {
            List<Future<HttpStatusCode>> attempts = new ArrayList<>();
            for (int driver = 1; driver <= DRIVERS; driver++) {
                String body = """
                        {"spaceId": %d, "driverName": "Driver %d", "plate": "DL01AA%04d", "minutes": 30}"""
                        .formatted(spaceId, driver, driver);
                attempts.add(pool.submit(() -> {
                    startingGun.await();
                    ResponseEntity<String> response = rest.postForEntity("/api/reservations", json(body), String.class);
                    return response.getStatusCode();
                }));
            }
            startingGun.countDown();

            List<HttpStatusCode> statuses = new ArrayList<>();
            for (Future<HttpStatusCode> attempt : attempts) {
                statuses.add(attempt.get(60, TimeUnit.SECONDS));
            }
            Map<HttpStatusCode, Long> byStatus = statuses.stream()
                    .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));

            assertThat(byStatus).containsOnlyKeys(HttpStatus.CREATED, HttpStatus.CONFLICT);
            assertThat(byStatus.get(HttpStatus.CREATED)).isEqualTo(1);
            assertThat(byStatus.get(HttpStatus.CONFLICT)).isEqualTo(DRIVERS - 1);
        } finally {
            pool.shutdownNow();
        }

        assertThat(jdbc.queryForObject(
                "select count(*) from reservation where space_id = ? and status = 'ACTIVE'", Long.class, spaceId))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("select status from space where id = ?", String.class, spaceId))
                .isEqualTo("RESERVED");
    }

    private static HttpEntity<String> json(String body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return new HttpEntity<>(body, headers);
    }
}
