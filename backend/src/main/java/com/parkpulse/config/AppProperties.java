package com.parkpulse.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Application settings under the {@code app.*} prefix.
 *
 * @param cors browser origins allowed to call the REST API and open the STOMP WebSocket
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(Cors cors) {

    /** Bound from {@code APP_CORS_ALLOWED_ORIGINS}, a comma-separated list. */
    public record Cors(List<String> allowedOrigins) {
        public Cors {
            allowedOrigins = allowedOrigins == null ? List.of() : List.copyOf(allowedOrigins);
        }
    }

    public AppProperties {
        cors = cors == null ? new Cors(List.of()) : cors;
    }
}
