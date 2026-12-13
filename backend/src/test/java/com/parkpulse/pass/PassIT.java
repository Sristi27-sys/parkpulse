package com.parkpulse.pass;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.time.YearMonth;
import java.time.ZoneId;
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

/** Monthly passes at Cyber Hub (garage 2): bought by a signed-in driver, they make that car's bookings free. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.security.admin-email=admin@test.dev",
        "app.security.admin-password=admin-password-1",
        "app.security.jwt-secret=an-integration-test-secret-of-32+bytes"})
class PassIT extends PostgresIntegrationTest {

    private static final String THIS_MONTH = YearMonth.now(ZoneId.of("Asia/Kolkata")).toString();

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private String driver;

    @BeforeEach
    void signUp() {
        resetBookings(jdbc);
        driver = rest.postForEntity("/api/auth/register",
                Map.of("email", "pass-holder@example.com", "password", "correct horse", "displayName", "Pia"),
                JsonNode.class).getBody().get("token").asText();
    }

    @AfterEach
    void cleanUp() {
        resetBookings(jdbc);
        jdbc.update("delete from monthly_pass");
        jdbc.update("update pass_price set price_paise = 300000 where garage_id = 2");
        jdbc.update("delete from admin_activity");
        jdbc.update("delete from app_user where email = 'pass-holder@example.com'");
    }

    @Test
    void aPassMakesThatCarsBookingsFree() {
        assertThat(rest.getForObject("/api/garages/2/pass-price", JsonNode.class).get("pricePaise").asInt())
                .isEqualTo(300000);
        ResponseEntity<JsonNode> bought = buy("hr26 ps-0001", THIS_MONTH, "UPI");
        assertThat(bought.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String number = bought.getBody().get("passNumber").asText();
        assertThat(number).matches("PASS-\\d{6}-\\d{6}");
        assertThat(bought.getBody().get("plate").asText()).isEqualTo("HR26PS0001");
        assertThat(exchange("/api/passes/mine", HttpMethod.GET, null, driver).getBody()).hasSize(1);

        long space = jdbc.queryForObject("""
                select s.id from space s join level l on l.id = s.level_id
                where l.garage_id = 2 and s.status = 'FREE' order by s.id limit 1""", Long.class);
        JsonNode quote = rest.getForObject(
                "/api/reservations/quote?spaceId=" + space + "&minutes=60&plate=HR26PS0001", JsonNode.class);
        assertThat(quote.get("amountPaise").asInt()).isZero();
        assertThat(quote.get("passNumber").asText()).isEqualTo(number);

        // A guest booking for the same car is covered too: the pass belongs to the car.
        JsonNode booking = rest.postForEntity("/api/reservations",
                Map.of("spaceId", space, "driverName", "Pia", "plate", "HR26 PS 0001", "minutes", 60),
                JsonNode.class).getBody();
        assertThat(booking.get("amountPaise").asInt()).isZero();
        assertThat(booking.get("paymentStatus").asText()).isEqualTo("PAID");
        JsonNode receipt = rest.getForObject("/api/reservations/" + booking.get("id").asLong() + "/receipt",
                JsonNode.class);
        assertThat(receipt.get("method").asText()).isEqualTo("PASS");

        // Another car still pays.
        JsonNode other = rest.getForObject(
                "/api/reservations/quote?spaceId=" + space + "&minutes=60&plate=HR26PS0002", JsonNode.class);
        assertThat(other.get("amountPaise").asInt()).isPositive();
        assertThat(other.get("passNumber").isNull()).isTrue();

        JsonNode takings = exchange("/api/admin/garages/2/takings", HttpMethod.GET, null, admin()).getBody();
        assertThat(takings.get("passesSold").asLong()).isEqualTo(1);
        assertThat(takings.get("passRevenuePaise").asLong()).isEqualTo(300000);
        assertThat(takings.get("paid").asLong()).isZero();
    }

    @Test
    void refusesADuplicateAPastMonthAGuestOrPayingByPass() {
        assertThat(buy("HR26PS0001", THIS_MONTH, "CARD").getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(buy("HR26 PS 0001", THIS_MONTH, "UPI").getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        String lastMonth = YearMonth.parse(THIS_MONTH).minusMonths(1).toString();
        assertThat(buy("HR26PS0001", lastMonth, "UPI").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        String nextMonth = YearMonth.parse(THIS_MONTH).plusMonths(1).toString();
        assertThat(buy("HR26PS0001", nextMonth, "PASS").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(buy("HR26PS0001", nextMonth, "WALLET").getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(rest.postForEntity("/api/passes", Map.of("garageId", 2, "plate", "HR26PS0003", "month",
                THIS_MONTH, "method", "UPI"), JsonNode.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void theAdminSetsThePriceAndItIsLogged() {
        ResponseEntity<JsonNode> set = exchange("/api/admin/garages/2/pass-price", HttpMethod.PUT,
                Map.of("pricePaise", 250000), admin());
        assertThat(set.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(buy("HR26PS0001", THIS_MONTH, "UPI").getBody().get("pricePaise").asInt()).isEqualTo(250000);
        assertThat(exchange("/api/admin/activity", HttpMethod.GET, null, admin()).getBody().get(0).get("summary")
                .asText()).isEqualTo("Monthly pass: ₹3000 → ₹2500");
        assertThat(exchange("/api/admin/garages/2/pass-price", HttpMethod.PUT, Map.of("pricePaise", 250000), driver)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    private ResponseEntity<JsonNode> buy(String plate, String month, String method) {
        return exchange("/api/passes", HttpMethod.POST,
                Map.of("garageId", 2, "plate", plate, "month", month, "method", method), driver);
    }

    private String admin() {
        return rest.postForEntity("/api/auth/login",
                Map.of("email", "admin@test.dev", "password", "admin-password-1"), JsonNode.class)
                .getBody().get("token").asText();
    }

    private ResponseEntity<JsonNode> exchange(String url, HttpMethod method, Object body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return rest.exchange(url, method, new HttpEntity<>(body, headers), JsonNode.class);
    }
}
