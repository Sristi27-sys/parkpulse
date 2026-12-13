package com.parkpulse.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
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

/** The admin API: only an admin token gets in; rates change new quotes; stats count the day and month. */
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
        jdbc.update("delete from admin_activity");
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
    void aRateChangeIsLogged() {
        putRates(List.of(Map.of("spaceType", "STANDARD", "paisePerHour", 7550)));
        putRates(List.of(Map.of("spaceType", "STANDARD", "paisePerHour", 7550)));

        JsonNode log = get("/api/admin/activity", admin).getBody();

        assertThat(log).singleElement().satisfies(entry -> {
            assertThat(entry.get("action").asText()).isEqualTo("RATES");
            assertThat(entry.get("actor").asText()).isNotBlank();
            assertThat(entry.get("garageName").asText()).isEqualTo("Cyber Hub");
            assertThat(entry.get("summary").asText()).isEqualTo("Rates: Standard ₹60 → ₹75.50 an hour");
        });
        assertThat(get("/api/admin/activity?limit=500", admin).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void takingsDownloadAsCsv() {
        long id = bookAndPay("HR26AB0004");
        String receipt = jdbc.queryForObject("select receipt_number from reservation where id = ?", String.class, id);
        long amount = jdbc.queryForObject("select amount_paise from reservation where id = ?", Long.class, id);

        ResponseEntity<String> csv = rest.exchange("/api/admin/garages/2/takings.csv", HttpMethod.GET,
                new HttpEntity<>(headers(admin)), String.class);

        assertThat(csv.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(csv.getHeaders().getContentType().toString()).startsWith("text/csv");
        assertThat(csv.getHeaders().getContentDisposition().getFilename())
                .isEqualTo("parkpulse-garage-2-" + YearMonth.now(ZoneId.of("Asia/Kolkata")) + ".csv");
        String[] lines = csv.getBody().split("\r\n");
        assertThat(lines).hasSize(2);
        assertThat(lines[0]).startsWith("receipt_number,paid_at,");
        assertThat(lines[1]).startsWith(receipt + ",").contains(",60,")
                .contains(String.format(",%d.%02d,", amount / 100, amount % 100)).endsWith(",UPI");
        assertThat(rest.getForEntity("/api/admin/garages/2/takings.csv", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void busyHoursCoverTheWholeWeek() {
        JsonNode busy = get("/api/admin/garages/2/busy-hours?weeks=2", admin).getBody();

        assertThat(busy.get("weeks").asInt()).isEqualTo(2);
        assertThat(busy.get("cells")).hasSize(7 * 24);
        assertThat(busy.get("cells").get(0).get("dayOfWeek").asInt()).isEqualTo(1);
        assertThat(busy.get("cells").get(25).get("hour").asInt()).isEqualTo(1);
        assertThat(get("/api/admin/garages/2/busy-hours?weeks=9", admin).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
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

    @Test
    void takingsAreKeptForEveryMonth() {
        long kept = bookAndPay("HR26AB0001");
        long lastMonth = bookAndPay("HR26AB0002");
        long refunded = bookAndPay("HR26AB0003");
        jdbc.update("update reservation set paid_at = paid_at - interval '1 month' where id = ?", lastMonth);
        jdbc.update("update reservation set payment_status = 'REFUNDED' where id = ?", refunded);
        long keptAmount = jdbc.queryForObject("select amount_paise from reservation where id = ?", Long.class, kept);
        LocalDate keptDay = jdbc.queryForObject(
                "select (paid_at at time zone 'Asia/Kolkata')::date from reservation where id = ?",
                LocalDate.class, kept);

        JsonNode month = get("/api/admin/garages/2/takings", admin).getBody();

        YearMonth thisMonth = YearMonth.now(ZoneId.of("Asia/Kolkata"));
        assertThat(month.get("month").asText()).isEqualTo(thisMonth.toString());
        assertThat(month.get("paid").asLong()).isEqualTo(1);
        assertThat(month.get("revenuePaise").asLong()).isEqualTo(keptAmount);
        assertThat(month.get("days")).hasSize(thisMonth.lengthOfMonth());
        assertThat(month.get("days")).filteredOn(d -> d.get("paid").asLong() > 0).singleElement()
                .satisfies(d -> assertThat(d.get("date").asText()).isEqualTo(keptDay.toString()));

        JsonNode previous = get("/api/admin/garages/2/takings?month=" + YearMonth.from(keptDay).minusMonths(1),
                admin).getBody();
        assertThat(previous.get("paid").asLong()).isEqualTo(1);
        assertThat(get("/api/admin/garages/1/takings", admin).getBody().get("paid").asLong()).isZero();
    }

    @Test
    void rejectsABadOrFutureMonth() {
        assertThat(get("/api/admin/garages/2/takings?month=December", admin).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        String nextMonth = YearMonth.now(ZoneId.of("Asia/Kolkata")).plusMonths(1).toString();
        assertThat(get("/api/admin/garages/2/takings?month=" + nextMonth, admin).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(get("/api/admin/garages/2/takings", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    private long bookAndPay(String plate) {
        long space = jdbc.queryForObject("""
                select s.id from space s join level l on l.id = s.level_id
                where l.garage_id = 2 and s.status = 'FREE' order by s.id limit 1""", Long.class);
        long id = rest.postForEntity("/api/reservations",
                Map.of("spaceId", space, "driverName", "Asha", "plate", plate, "minutes", 60),
                JsonNode.class).getBody().get("id").asLong();
        rest.postForEntity("/api/reservations/" + id + "/pay", Map.of("method", "UPI"), JsonNode.class);
        return id;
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
