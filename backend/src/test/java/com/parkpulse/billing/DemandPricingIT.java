package com.parkpulse.billing;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.TestDatabase;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;

/**
 * Demand pricing on: prices follow how full Connaught Place is, now or as forecast for later. Not a
 * {@code PostgresIntegrationTest}: that base class turns demand pricing off with a dynamic property.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.security.admin-email=admin@test.dev",
        "app.security.admin-password=admin-password-1",
        "app.security.jwt-secret=an-integration-test-secret-of-32+bytes"})
class DemandPricingIT {

    /** Connaught Place: no other test books there. */
    private static final long GARAGE = 3;

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private List<Map<String, Object>> saved;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        TestDatabase.register(registry);
        registry.add("app.simulator.enabled", () -> "false");
        registry.add("app.rate-limit.enabled", () -> "false");
        registry.add("app.pricing.demand-enabled", () -> "true");
    }

    @BeforeEach
    void remember() {
        clearBookings();
        saved = jdbc.queryForList("""
                select s.id, s.status from space s join level l on l.id = s.level_id where l.garage_id = ?""", GARAGE);
    }

    @AfterEach
    void restore() {
        clearBookings();
        saved.forEach(row -> jdbc.update("update space set status = ?, version = version + 1 where id = ?",
                row.get("status"), row.get("id")));
        jdbc.update("update demand_pricing set enabled = true, quiet_below = 30, quiet_discount = 10, busy_from = 70, "
                + "busy_surcharge = 20, full_from = 90, full_surcharge = 40 where garage_id = ?", GARAGE);
    }

    @Test
    void aNearlyFullGarageCostsMoreAndAQuietOneLess() {
        fillTo(95);
        JsonNode full = quote(freeSpace(), 60, null);
        assertThat(full.get("demandTier").asText()).isEqualTo("FULL");
        assertThat(full.get("adjustmentPercent").asInt()).isEqualTo(40);
        assertThat(full.get("paisePerHour").asInt()).isEqualTo(full.get("basePaisePerHour").asInt() * 140 / 100);

        fillTo(10);
        JsonNode quiet = quote(freeSpace(), 60, null);
        assertThat(quiet.get("demandTier").asText()).isEqualTo("QUIET");
        assertThat(quiet.get("paisePerHour").asInt()).isEqualTo(quiet.get("basePaisePerHour").asInt() * 90 / 100);
        assertThat(quiet.get("demandPercent").asDouble()).isBetween(9.0, 11.0);
    }

    @Test
    void theBookingPaysWhatTheQuoteSaid() {
        fillTo(80);
        long space = freeSpace();
        JsonNode quote = quote(space, 45, null);

        ResponseEntity<JsonNode> booked = rest.postForEntity("/api/reservations", Map.of("spaceId", space,
                "driverName", "Asha", "plate", "DL3CAF4521", "minutes", 45), JsonNode.class);

        assertThat(quote.get("demandTier").asText()).isEqualTo("BUSY");
        assertThat(booked.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(booked.getBody().get("amountPaise").asInt()).isEqualTo(quote.get("amountPaise").asInt());
    }

    @Test
    void aLaterSlotIsPricedByTheForecastForThatHour() {
        Instant inThreeHours = Instant.now().plus(3, ChronoUnit.HOURS);
        JsonNode forecast = rest.getForObject("/api/garages/{id}/analytics/forecast?hours=3", JsonNode.class, GARAGE);
        double expected = forecast.get("hours").get(2).get("percent").asDouble();

        JsonNode later = quote(freeSpace(), 60, inThreeHours);

        assertThat(later.get("demandPercent").asDouble()).isEqualTo(expected);
    }

    @Test
    void anAdminCanTuneOrTurnItOff() {
        String admin = rest.postForEntity("/api/auth/login",
                Map.of("email", "admin@test.dev", "password", "admin-password-1"), JsonNode.class)
                .getBody().get("token").asText();
        fillTo(75);

        ResponseEntity<JsonNode> bad = put(admin, Map.of("enabled", true, "quietBelow", 80, "quietDiscount", 10,
                "busyFrom", 70, "busySurcharge", 20, "fullFrom", 90, "fullSurcharge", 40));
        ResponseEntity<JsonNode> tuned = put(admin, Map.of("enabled", true, "quietBelow", 20, "quietDiscount", 5,
                "busyFrom", 60, "busySurcharge", 30, "fullFrom", 85, "fullSurcharge", 50));

        assertThat(bad.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(tuned.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(tuned.getBody().get("now").get("percent").asInt()).isEqualTo(30);
        assertThat(quote(freeSpace(), 60, null).get("adjustmentPercent").asInt()).isEqualTo(30);

        put(admin, Map.of("enabled", false, "quietBelow", 20, "quietDiscount", 5, "busyFrom", 60,
                "busySurcharge", 30, "fullFrom", 85, "fullSurcharge", 50));
        JsonNode plain = quote(freeSpace(), 60, null);
        assertThat(plain.get("demandTier").asText()).isEqualTo("NORMAL");
        assertThat(plain.get("paisePerHour").asInt()).isEqualTo(plain.get("basePaisePerHour").asInt());

        HttpHeaders none = new HttpHeaders();
        assertThat(rest.exchange("/api/admin/garages/{id}/demand-pricing", HttpMethod.GET, new HttpEntity<>(none),
                JsonNode.class, GARAGE).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    private void clearBookings() {
        jdbc.update("delete from reservation");
        jdbc.update("update space set status = 'FREE', version = version + 1 where status = 'RESERVED'");
    }

    /** Sets the garage to {@code percent} taken: that share of its spaces OCCUPIED, the rest FREE. */
    private void fillTo(int percent) {
        int total = saved.size();
        int taken = total * percent / 100;
        for (int i = 0; i < total; i++) {
            jdbc.update("update space set status = ?, version = version + 1 where id = ?",
                    i < taken ? "OCCUPIED" : "FREE", saved.get(i).get("id"));
        }
    }

    private long freeSpace() {
        return jdbc.queryForObject("""
                select s.id from space s join level l on l.id = s.level_id
                where l.garage_id = ? and s.status = 'FREE' and s.type = 'STANDARD' order by s.id desc limit 1""",
                Long.class, GARAGE);
    }

    private JsonNode quote(long spaceId, int minutes, Instant startsAt) {
        String url = "/api/reservations/quote?spaceId=" + spaceId + "&minutes=" + minutes
                + (startsAt == null ? "" : "&startsAt=" + startsAt);
        ResponseEntity<JsonNode> response = rest.getForEntity(url, JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private ResponseEntity<JsonNode> put(String token, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return rest.exchange("/api/admin/garages/{id}/demand-pricing", HttpMethod.PUT, new HttpEntity<>(body, headers),
                JsonNode.class, GARAGE);
    }
}
