package com.parkpulse.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

/** Metrics are for a scraper or the admin only; every response carries its trace id. */
// Spring Boot tests switch metrics export off unless asked.
@AutoConfigureObservability
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.metrics.password=scrape-secret",
        "management.tracing.sampling.probability=1.0",
        "app.security.admin-email=admin@test.dev",
        "app.security.admin-password=admin-password-1",
        "app.security.jwt-secret=an-integration-test-secret-of-32+bytes"})
class MonitoringIT extends PostgresIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private SpaceGauges spaceGauges;

    @AfterEach
    void cleanUp() {
        resetBookings(jdbc);
    }

    @Test
    void prometheusNeedsTheScraperPasswordOrAnAdmin() {
        assertThat(rest.getForEntity("/api/actuator/prometheus", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(rest.withBasicAuth("metrics", "wrong").getForEntity("/api/actuator/prometheus", String.class)
                .getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        String admin = rest.postForEntity("/api/auth/login",
                Map.of("email", "admin@test.dev", "password", "admin-password-1"), JsonNode.class)
                .getBody().get("token").asText();
        HttpHeaders bearer = new HttpHeaders();
        bearer.setBearerAuth(admin);
        assertThat(rest.exchange("/api/actuator/metrics", HttpMethod.GET, new HttpEntity<>(bearer), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        // Health stays public: the frontend probes it.
        assertThat(rest.getForEntity("/api/actuator/health", String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void bookingsAndPaymentsAreCounted() {
        long space = freeSpaceId(jdbc, 0);
        long id = rest.postForEntity("/api/reservations",
                Map.of("spaceId", space, "driverName", "Asha", "plate", "HR26AB4321", "minutes", 60),
                JsonNode.class).getBody().get("id").asLong();
        rest.postForEntity("/api/reservations/" + id + "/pay", Map.of("method", "CARD"), JsonNode.class);
        spaceGauges.refresh();

        String metrics = rest.withBasicAuth("metrics", "scrape-secret")
                .getForObject("/api/actuator/prometheus", String.class);

        assertThat(metrics)
                .containsPattern("parkpulse_bookings_total\\{[^}]*demand_tier=\"normal\"[^}]*start=\"now\"[^}]*} [1-9]")
                .containsPattern("parkpulse_payments_total\\{[^}]*method=\"card\"[^}]*} [1-9]")
                .contains("parkpulse_takings_rupees_total")
                .containsPattern("parkpulse_spaces\\{[^}]*status=\"reserved\"[^}]*} [1-9]")
                .contains("http_server_requests_seconds_bucket")
                .contains("application=\"parkpulse-api\"");
    }

    @Test
    void responsesAndErrorsCarryTheTraceId() {
        ResponseEntity<JsonNode> missing = rest.getForEntity("/api/reservations/999999/receipt", JsonNode.class);

        assertThat(missing.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        String header = missing.getHeaders().getFirst(TraceIds.HEADER);
        assertThat(header).matches("[0-9a-f]{32}");
        assertThat(missing.getBody().get("traceId").asText()).isEqualTo(header);
    }
}
