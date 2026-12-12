package com.parkpulse.config;

import java.time.Duration;
import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Application settings under the {@code app.*} prefix.
 *
 * @param cors      browser origins allowed to call the REST API and open the STOMP WebSocket
 * @param timezone  the garage's local time zone: drives simulator rush hours and analytics days
 * @param simulator initial simulator settings (changeable at runtime through the API)
 * @param security  JWT signing and the bootstrap admin account
 * @param rateLimit per-client request limits on the endpoints that write
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(
        Cors cors, ZoneId timezone, Simulator simulator, Security security, RateLimit rateLimit) {

    /** Bound from {@code APP_CORS_ALLOWED_ORIGINS}, a comma-separated list. */
    public record Cors(List<String> allowedOrigins) {
        public Cors {
            allowedOrigins = allowedOrigins == null ? List.of() : List.copyOf(allowedOrigins);
        }
    }

    public record Simulator(boolean enabled, double eventsPerSecond) {
    }

    /**
     * @param jwtSecret     HS256 key, at least 32 bytes ({@code JWT_SECRET}). Blank: a random key per
     *                      start, so tokens stop working after a restart (fine for local runs).
     * @param tokenTtl      how long a sign-in lasts
     * @param adminEmail    the admin account created or updated at start-up
     * @param adminPassword its password ({@code ADMIN_PASSWORD}); blank means no admin account
     */
    public record Security(String jwtSecret, Duration tokenTtl, String adminEmail, String adminPassword) {
        public Security {
            jwtSecret = jwtSecret == null ? "" : jwtSecret;
            tokenTtl = tokenTtl == null ? Duration.ofHours(12) : tokenTtl;
            adminEmail = adminEmail == null || adminEmail.isBlank() ? "admin@parkpulse.dev" : adminEmail;
            adminPassword = adminPassword == null ? "" : adminPassword;
        }
    }

    /**
     * @param enabled          off in tests that fire many requests from one address
     * @param authPerMinute    sign-in and sign-up attempts per client address per minute
     * @param writesPerMinute  other writes (reservations, simulator) per client address per minute
     */
    public record RateLimit(boolean enabled, int authPerMinute, int writesPerMinute) {
    }

    public AppProperties {
        cors = cors == null ? new Cors(List.of()) : cors;
        timezone = timezone == null ? ZoneId.of("Asia/Kolkata") : timezone;
        simulator = simulator == null ? new Simulator(true, 2.0) : simulator;
        security = security == null ? new Security(null, null, null, null) : security;
        rateLimit = rateLimit == null ? new RateLimit(true, 10, 30) : rateLimit;
    }
}
