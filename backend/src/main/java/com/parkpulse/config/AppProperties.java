package com.parkpulse.config;

import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Application settings under the {@code app.*} prefix.
 *
 * @param cors      browser origins allowed to call the REST API and open the STOMP WebSocket
 * @param timezone  the garage's local time zone: drives simulator rush hours and analytics days
 * @param simulator initial simulator settings (changeable at runtime through the API)
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(Cors cors, ZoneId timezone, Simulator simulator) {

    /** Bound from {@code APP_CORS_ALLOWED_ORIGINS}, a comma-separated list. */
    public record Cors(List<String> allowedOrigins) {
        public Cors {
            allowedOrigins = allowedOrigins == null ? List.of() : List.copyOf(allowedOrigins);
        }
    }

    public record Simulator(boolean enabled, double eventsPerSecond) {
    }

    public AppProperties {
        cors = cors == null ? new Cors(List.of()) : cors;
        timezone = timezone == null ? ZoneId.of("Asia/Kolkata") : timezone;
        simulator = simulator == null ? new Simulator(true, 2.0) : simulator;
    }
}
