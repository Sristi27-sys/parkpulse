package com.parkpulse.account;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.util.Map;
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

/** Accounts end to end: sign-up, sign-in, linked reservations, ownership and the admin role. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.security.admin-email=Admin@Test.dev",
        "app.security.admin-password=admin-password-1",
        "app.security.jwt-secret=an-integration-test-secret-of-32+bytes"})
class AuthIT extends PostgresIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void reset() {
        resetBookings(jdbc);
        jdbc.update("delete from app_user where role = 'USER'");
    }

    @Test
    void signUpSignInAndSeeOnlyMyReservations() {
        String asha = register("asha@example.com", "Asha");
        JsonNode me = rest.exchange("/api/auth/me", HttpMethod.GET, withToken(asha, null), JsonNode.class).getBody();
        assertThat(me.get("displayName").asText()).isEqualTo("Asha");

        // Signing in again, with a differently cased email, works too.
        assertThat(login("ASHA@example.com", "correct horse").getStatusCode()).isEqualTo(HttpStatus.OK);

        long space = freeSpaceId(jdbc, 0);
        long mine = reserve(space, asha).get("id").asLong();
        reserve(freeSpaceId(jdbc, 1), null); // a guest's reservation

        JsonNode list = rest.exchange("/api/reservations/mine", HttpMethod.GET, withToken(asha, null), JsonNode.class)
                .getBody();
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("id").asLong()).isEqualTo(mine);
    }

    @Test
    void onlyTheOwnerCanCancelASignedInReservation() {
        String asha = register("asha@example.com", "Asha");
        String ravi = register("ravi@example.com", "Ravi");
        long id = reserve(freeSpaceId(jdbc, 0), asha).get("id").asLong();

        assertThat(cancel(id, null).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(cancel(id, ravi).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(cancel(id, asha).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    void guestReservationsCanStillBeCancelledById() {
        long id = reserve(freeSpaceId(jdbc, 0), null).get("id").asLong();
        assertThat(cancel(id, null).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    void rejectsADuplicateEmailAndAWrongPassword() {
        register("asha@example.com", "Asha");
        ResponseEntity<String> again = rest.postForEntity("/api/auth/register",
                Map.of("email", "ASHA@example.com", "password", "another pass", "displayName", "A"), String.class);
        assertThat(again.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

        assertThat(login("asha@example.com", "wrong password").getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(login("nobody@example.com", "correct horse").getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void theAdminFromTheEnvironmentCanChangeTheSimulatorAndUsersCannot() {
        String admin = login("admin@test.dev", "admin-password-1").getBody().get("token").asText();
        String asha = register("asha@example.com", "Asha");
        Map<String, Object> settings = Map.of("enabled", false, "eventsPerSecond", 3);

        assertThat(putSimulator(settings, null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(putSimulator(settings, asha).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(putSimulator(settings, admin).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void anExpiredOrForgedTokenIsRejected() {
        // Change one character in the middle of the signature (the last one can carry only padding bits).
        String token = register("asha@example.com", "Asha");
        int at = token.lastIndexOf('.') + 10;
        String forged = token.substring(0, at) + (token.charAt(at) == 'A' ? 'B' : 'A') + token.substring(at + 1);
        ResponseEntity<String> response =
                rest.exchange("/api/garages", HttpMethod.GET, withToken(forged, null), String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getHeaders().getFirst(HttpHeaders.WWW_AUTHENTICATE)).contains("invalid_token");
    }

    // ---- helpers ------------------------------------------------------------------------------

    private String register(String email, String name) {
        ResponseEntity<JsonNode> response = rest.postForEntity("/api/auth/register",
                Map.of("email", email, "password", "correct horse", "displayName", name), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return response.getBody().get("token").asText();
    }

    private ResponseEntity<JsonNode> login(String email, String password) {
        return rest.postForEntity("/api/auth/login", Map.of("email", email, "password", password), JsonNode.class);
    }

    private JsonNode reserve(long spaceId, String token) {
        Map<String, Object> body = Map.of("spaceId", spaceId, "driverName", "Asha", "plate", "UP16AB1234",
                "minutes", 30);
        ResponseEntity<JsonNode> response =
                rest.exchange("/api/reservations", HttpMethod.POST, withToken(token, body), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return response.getBody();
    }

    private ResponseEntity<String> cancel(long id, String token) {
        return rest.exchange("/api/reservations/" + id, HttpMethod.DELETE, withToken(token, null), String.class);
    }

    private ResponseEntity<String> putSimulator(Map<String, Object> settings, String token) {
        return rest.exchange("/api/simulator", HttpMethod.PUT, withToken(token, settings), String.class);
    }

    private static <T> HttpEntity<T> withToken(String token, T body) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return new HttpEntity<>(body, headers);
    }
}
