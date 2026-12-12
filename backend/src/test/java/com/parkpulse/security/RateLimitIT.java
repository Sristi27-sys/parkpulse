package com.parkpulse.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.support.TestDatabase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Not a {@code PostgresIntegrationTest}: that base class switches rate limiting off with a dynamic
 * property, which would win over this class's own settings.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RateLimitIT {

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        TestDatabase.register(registry);
        registry.add("app.simulator.enabled", () -> "false");
        registry.add("app.rate-limit.enabled", () -> "true");
        registry.add("app.rate-limit.auth-per-minute", () -> "3");
    }

    @Autowired
    private TestRestTemplate rest;

    @Test
    void theFourthSignInAttemptInAMinuteIsA429TheBrowserCanRead() throws InterruptedException {
        // The four attempts must fall in one fixed window: do not start just before the minute rolls over.
        while (java.time.Instant.now().getEpochSecond() % 60 >= 57) {
            Thread.sleep(250);
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://localhost:5173");
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, String>> attempt =
                new HttpEntity<>(Map.of("email", "nobody@example.com", "password", "guess"), headers);

        for (int i = 0; i < 3; i++) {
            assertThat(rest.postForEntity("/api/auth/login", attempt, String.class).getStatusCode())
                    .isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        ResponseEntity<String> limited = rest.postForEntity("/api/auth/login", attempt, String.class);

        assertThat(limited.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(limited.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).matches("\\d+");
        assertThat(limited.getHeaders().getAccessControlAllowOrigin()).isEqualTo("http://localhost:5173");
        assertThat(limited.getBody()).contains("Too many requests");

        // Reads are never limited.
        assertThat(rest.getForEntity("/api/garages", String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
    }
}
