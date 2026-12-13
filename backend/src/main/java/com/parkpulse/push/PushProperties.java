package com.parkpulse.push;

import java.time.Duration;
import java.util.List;
import java.util.Locale;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Web Push settings under {@code app.push}.
 *
 * @param enabled          off: the public key endpoint answers 404 and nothing is sent
 * @param subject          the VAPID contact (a {@code mailto:} or {@code https:} URL) push services may use
 * @param allowedHosts     push services we deliver to (a host or any of its subdomains). Browsers hand us
 *                         the endpoint URL, so without this list the API could be made to POST anywhere.
 * @param requireHttps     only off in tests, which run a plain HTTP push service on localhost
 * @param perUserLimit     devices kept per user; the oldest is dropped beyond this
 * @param requestTimeout   how long one delivery may take
 */
@ConfigurationProperties(prefix = "app.push")
public record PushProperties(Boolean enabled, String subject, List<String> allowedHosts, Boolean requireHttps,
        Integer perUserLimit, Duration requestTimeout) {

    public PushProperties {
        enabled = enabled == null || enabled;
        subject = subject == null || subject.isBlank() ? "https://github.com/Sristi27-sys/parkpulse" : subject;
        allowedHosts = allowedHosts == null || allowedHosts.isEmpty()
                ? List.of("fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com")
                : allowedHosts.stream().map(h -> h.trim().toLowerCase(Locale.ROOT)).toList();
        requireHttps = requireHttps == null || requireHttps;
        perUserLimit = perUserLimit == null || perUserLimit < 1 ? 10 : perUserLimit;
        requestTimeout = requestTimeout == null ? Duration.ofSeconds(10) : requestTimeout;
    }

    /** Whether we may deliver to this host: one of the allowed hosts or a subdomain of one. */
    boolean allowsHost(String host) {
        String h = host.toLowerCase(Locale.ROOT);
        return allowedHosts.stream().anyMatch(a -> h.equals(a) || h.endsWith("." + a));
    }
}
