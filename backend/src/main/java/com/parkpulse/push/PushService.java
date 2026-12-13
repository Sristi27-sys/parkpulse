package com.parkpulse.push;

import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import java.util.Locale;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.common.NotFoundException;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;

/**
 * Web Push: stores each browser's subscription and delivers booking alerts to it, encrypted
 * (RFC 8291) and signed with the server's VAPID key (RFC 8292). Deliveries run on virtual threads
 * after the alert is saved, so a slow push service never holds up a booking. A subscription the push
 * service says is gone (404 or 410) is deleted.
 */
@Service
public class PushService {

    /**
     * One alert. {@code ttl} is how long the push service keeps it for a device that is offline;
     * {@code urgent} asks it to wake a sleeping phone.
     */
    public record PushMessage(String kind, String title, String body, @Nullable Long reservationId, boolean urgent,
            Duration ttl) {
    }

    private static final Logger log = LoggerFactory.getLogger(PushService.class);

    private final PushProperties properties;
    private final PushSubscriptions subscriptions;
    private final VapidKeys vapid;
    private final ObjectMapper json;
    private final Clock clock;
    private final HttpClient http;
    private final ExecutorService deliveries = Executors.newVirtualThreadPerTaskExecutor();

    private final ObservationRegistry observations;

    public PushService(PushProperties properties, PushSubscriptions subscriptions, VapidKeys vapid,
            ObjectMapper json, Clock clock, ObservationRegistry observations) {
        this.observations = observations;
        this.properties = properties;
        this.subscriptions = subscriptions;
        this.vapid = vapid;
        this.json = json;
        this.clock = clock;
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    public String publicKey() {
        requireEnabled();
        return vapid.publicKey();
    }

    /** Saves a browser's subscription and sends it a first alert, so the user sees it works. */
    public void subscribe(long userId, String endpoint, String p256dh, String auth) {
        requireEnabled();
        URI uri = checkEndpoint(endpoint);
        checkKeys(p256dh, auth);
        PushSubscriptions.Stored saved = subscriptions.save(userId, uri.toString(), p256dh, auth, clock.instant());
        subscriptions.trim(userId, properties.perUserLimit());
        PushMessage hello = new PushMessage("HELLO", "Alerts are on",
                "ParkPulse will tell you here when a hold starts, ends soon, expires or moves.", null, false,
                Duration.ofMinutes(10));
        submit(saved, hello);
    }

    public void unsubscribe(long userId, String endpoint) {
        subscriptions.delete(userId, endpoint);
    }

    /** Sends {@code message} to every device of the user. Returns at once; delivery runs in the background. */
    public void send(long userId, PushMessage message) {
        if (!properties.enabled()) {
            return;
        }
        for (PushSubscriptions.Stored subscription : subscriptions.forUser(userId)) {
            submit(subscription, message);
        }
    }

    /**
     * Delivers on a virtual thread, observed as {@code parkpulse.push.delivery} (a timer by kind and
     * outcome, and a span that is a child of the request that caused it).
     */
    private void submit(PushSubscriptions.Stored subscription, PushMessage message) {
        Observation parent = observations.getCurrentObservation();
        deliveries.submit(() -> {
            Observation observation = Observation.createNotStarted("parkpulse.push.delivery", observations)
                    .parentObservation(parent)
                    .contextualName("push " + message.kind().toLowerCase(Locale.ROOT))
                    .lowCardinalityKeyValue("kind", message.kind());
            observation.observe(() -> observation.lowCardinalityKeyValue("outcome", deliver(subscription, message)));
        });
    }

    /** Returns the outcome: delivered, gone (subscription removed), rejected or failed. */
    private String deliver(PushSubscriptions.Stored subscription, PushMessage message) {
        URI endpoint = URI.create(subscription.endpoint());
        try {
            byte[] body = WebPushCrypto.encrypt(payload(message),
                    WebPushCrypto.fromBase64Url(subscription.p256dh()),
                    WebPushCrypto.fromBase64Url(subscription.auth()));
            HttpRequest.Builder request = HttpRequest.newBuilder(endpoint)
                    .timeout(properties.requestTimeout())
                    .header("TTL", Long.toString(message.ttl().toSeconds()))
                    .header("Urgency", message.urgent() ? "high" : "normal")
                    .header("Content-Type", "application/octet-stream")
                    .header("Content-Encoding", "aes128gcm")
                    .header("Authorization", vapid.authorization(endpoint))
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body));
            if (message.reservationId() != null) {
                // A newer alert about the same booking replaces one still waiting for an offline device.
                request.header("Topic", "booking-" + message.reservationId());
            }
            HttpResponse<Void> response = http.send(request.build(), HttpResponse.BodyHandlers.discarding());
            int status = response.statusCode();
            if (status == 404 || status == 410) {
                subscriptions.delete(subscription.id());
                log.debug("Push subscription {} is gone ({}); removed it", subscription.id(), status);
                return "gone";
            } else if (status >= 300) {
                log.warn("Push service {} answered {} for subscription {}", endpoint.getHost(), status,
                        subscription.id());
                return "rejected";
            }
            return "delivered";
        } catch (IOException | RuntimeException ex) {
            log.warn("Could not deliver a push to {}: {}", endpoint.getHost(), ex.toString());
            return "failed";
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return "failed";
        }
    }

    private byte[] payload(PushMessage message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("kind", message.kind());
        body.put("title", message.title());
        body.put("body", message.body());
        body.put("reservationId", message.reservationId());
        try {
            return json.writeValueAsBytes(body);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** Only real push services: the browser gives us this URL, and we POST to it. */
    private URI checkEndpoint(String endpoint) {
        URI uri;
        try {
            uri = new URI(endpoint);
        } catch (URISyntaxException ex) {
            throw new FieldValidationException("endpoint", "is not a URL");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        boolean schemeOk = scheme.equals("https") || (!properties.requireHttps() && scheme.equals("http"));
        if (!schemeOk || uri.getHost() == null || uri.getRawUserInfo() != null) {
            throw new FieldValidationException("endpoint", "must be an https push service URL");
        }
        if (!properties.allowsHost(uri.getHost())) {
            throw new FieldValidationException("endpoint", "is not a known push service");
        }
        return uri;
    }

    private static void checkKeys(String p256dh, String auth) {
        try {
            WebPushCrypto.decodePoint(WebPushCrypto.fromBase64Url(p256dh));
        } catch (IllegalArgumentException ex) {
            throw new FieldValidationException("keys.p256dh", "must be the browser's P-256 key");
        }
        byte[] secret;
        try {
            secret = WebPushCrypto.fromBase64Url(auth);
        } catch (IllegalArgumentException ex) {
            throw new FieldValidationException("keys.auth", "must be base64url");
        }
        if (secret.length != 16) {
            throw new FieldValidationException("keys.auth", "must be 16 bytes");
        }
    }

    private void requireEnabled() {
        if (!properties.enabled()) {
            throw new NotFoundException("Push alerts are turned off on this server");
        }
    }

    @PreDestroy
    void stop() {
        deliveries.shutdown();
    }
}
