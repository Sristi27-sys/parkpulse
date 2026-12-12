package com.parkpulse.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

/** The admin API: only an admin token gets in; rates change new quotes; stats count the day. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.security.admin-email=Admin@Test.dev",
        "app.security.admin-password=admin-password-1",
        "app.security.jwt-secret=an-integration-test-secret-of-32+bytes"})
class AdminIT extends PostgresIntegrationTest {

    /** Cyber Hub, so changing its rates cannot affect tests that price Central Plaza. */
    private static final long GARAGE = 2;

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private String admin;

    @BeforeEach
    void signIn() {
        resetBookings(jdbc);
        admin = rest.postForEntity("/api/auth/login",
                Map.of("email", "admin@test.dev", "password", "admin-password-1"), JsonNode.class)
                .getBody().get("token").asText();
    }

    @AfterEach
    void restoreRates() {
        jdbc.update("update parking_rate set paise_per_hour = 6000 where garage_id = 2 and space_type = 'STANDARD'");
        resetBookings(jdbc);
    }

    @Test
    void onlyAnAdminCanUseIt() {
        String user = rest.postForEntity("/api/auth/register",
                Map.of("email", "someone@example.com", "password", "correct horse", "displayName", "S"),
                JsonNode.class).getBody().get("token").asText();
        jdbc.update("delete from app_user where email = 'someone@example.com'");

        assertThat(get("/api/admin/garages/2/stats", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(get("/api/admin/garages/2/stats", user).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(get("/api/admin/garages/2/stats", admin).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(get("/api/admin/garages/99/stats", admin).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void aNewRateAppliesToNewQuotes() {
        long space = jdbc.queryForObject("""
                select s.id from space s join level l on l.id = s.level_id
                where l.garage_id = 2 and s.type = 'STANDARD' and s.status = 'FREE' order by s.id limit 1""",
                Long.class);

        ResponseEntity<JsonNode> updated = putRates(List.of(Map.of("spaceType", "STANDARD", "paisePerHour", 7500)));

        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(updated.getBody()).anySatisfy(rate -> {
            assertThat(rate.get("spaceType").asText()).isEqualTo("STANDARD");
            assertThat(rate.get("paisePerHour").asInt()).isEqualTo(7500);
        });
        JsonNode quote = get("/api/reservations/quote?spaceId=" + space + "&minutes=60", null).getBody();
        assertThat(quote.get("amountPaise").asInt()).isEqualTo(7500);
    }

    @Test
    void rejectsOutOfRangeAndRepeatedRates() {
        assertThat(putRates(List.of(Map.of("spaceType", "EV", "paisePerHour", 50))).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(putRates(List.of(Map.of("spaceType", "EV", "paisePerHour", 500),
                Map.of("spaceType", "EV", "paisePerHour", 600))).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void statsCountTodaysBookingsAndTakings() {
        long space = jdbc.queryForObject("""
                select s.id from space s join level l on l.id = s.level_id
                where l.garage_id = 2 and s.status = 'FREE' order by s.id limit 1""", Long.class);
        long id = rest.postForEntity("/api/reservations",
                Map.of("spaceId", space, "driverName", "Asha", "plate", "HR26AB1234", "minutes", 60),
                JsonNode.class).getBody().get("id").asLong();
        JsonNode paid = rest.postForEntity("/api/reservations/" + id + "/pay", Map.of("method", "UPI"),
                JsonNode.class).getBody();

        JsonNode stats = get("/api/admin/garages/2/stats", admin).getBody();

        assertThat(stats.get("bookingsToday").asLong()).isEqualTo(1);
        assertThat(stats.get("activeHolds").asLong()).isEqualTo(1);
        assertThat(stats.get("paidToday").asLong()).isEqualTo(1);
        assertThat(stats.get("revenuePaiseToday").asLong()).isEqualTo(paid.get("amountPaise").asLong());
    }

    private ResponseEntity<JsonNode> get(String url, String token) {
        return rest.exchange(url, HttpMethod.GET, new HttpEntity<>(headers(token)), JsonNode.class);
    }

    private ResponseEntity<JsonNode> putRates(List<Map<String, Object>> rates) {
        return rest.exchange("/api/admin/garages/" + GARAGE + "/rates", HttpMethod.PUT,
                new HttpEntity<>(rates, headers(admin)), JsonNode.class);
    }

    private static HttpHeaders headers(String token) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return headers;
    }
}
