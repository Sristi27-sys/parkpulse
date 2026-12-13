package com.parkpulse.push;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jwt.SignedJWT;
import com.parkpulse.notification.NotificationKind;
import com.parkpulse.notification.NotificationService;
import com.parkpulse.support.PostgresIntegrationTest;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.security.KeyPair;
import java.security.interfaces.ECPublicKey;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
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

/**
 * Web Push end to end against a stand-in push service on localhost: the API encrypts each alert so
 * only the subscribed "browser" can read it, signs it with its VAPID key, and forgets devices the push
 * service reports gone.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {"app.push.allowed-hosts=localhost", "app.push.require-https=false"})
class PushIT extends PostgresIntegrationTest {

    record Delivery(String path, HttpHeaders headers, byte[] body) {
    }

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private NotificationService notifications;

    @Autowired
    private ObjectMapper json;

    private HttpServer pushService;
    private final BlockingQueue<Delivery> deliveries = new LinkedBlockingQueue<>();

    @BeforeEach
    void startPushService() throws Exception {
        jdbc.update("delete from app_user where role = 'USER'");
        pushService = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        pushService.createContext("/", exchange -> {
            HttpHeaders headers = new HttpHeaders();
            exchange.getRequestHeaders().forEach(headers::addAll);
            deliveries.add(new Delivery(exchange.getRequestURI().getPath(), headers,
                    exchange.getRequestBody().readAllBytes()));
            exchange.sendResponseHeaders(exchange.getRequestURI().getPath().contains("gone") ? 410 : 201, -1);
            exchange.close();
        });
        pushService.start();
    }

    @AfterEach
    void stopPushService() {
        pushService.stop(0);
        jdbc.update("delete from app_user where role = 'USER'");
    }

    @Test
    void thePublicKeyIsAStableP256Point() {
        String first = publicKey();

        assertThat(WebPushCrypto.fromBase64Url(first)).hasSize(65);
        assertThat(publicKey()).isEqualTo(first);
    }

    @Test
    void alertsArriveEncryptedAndSigned() throws Exception {
        String token = register("asha@example.com");
        Browser browser = new Browser();

        assertThat(subscribe(token, endpoint("/devices/asha-phone"), browser).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);

        // A first alert confirms push works.
        Delivery hello = next();
        assertThat(hello.path()).isEqualTo("/devices/asha-phone");
        assertThat(browser.read(hello).get("kind").asText()).isEqualTo("HELLO");
        assertThat(hello.headers().getFirst("Content-Encoding")).isEqualTo("aes128gcm");

        // The VAPID token is ours, for this push service, and not yet expired.
        String authorization = hello.headers().getFirst("Authorization");
        assertThat(authorization).startsWith("vapid t=").endsWith(", k=" + publicKey());
        SignedJWT jwt = SignedJWT.parse(authorization.substring("vapid t=".length(), authorization.indexOf(',')));
        assertThat(jwt.verify(new ECDSAVerifier(WebPushCrypto.decodePoint(WebPushCrypto.fromBase64Url(publicKey())))))
                .isTrue();
        assertThat(jwt.getJWTClaimsSet().getAudience()).containsExactly("http://localhost:" + pushPort());
        assertThat(jwt.getJWTClaimsSet().getExpirationTime().toInstant()).isAfter(Instant.now());

        // A booking alert follows the in-app one; "ends soon" is urgent and short-lived.
        notifications.send(me(token), NotificationKind.EXPIRING, "Your hold ends in 2 minutes",
                "L1-B04 is held until 18:30.", null);
        Delivery expiring = next();
        JsonNode alert = browser.read(expiring);
        assertThat(alert.get("kind").asText()).isEqualTo("EXPIRING");
        assertThat(alert.get("title").asText()).isEqualTo("Your hold ends in 2 minutes");
        assertThat(expiring.headers().getFirst("Urgency")).isEqualTo("high");
        assertThat(expiring.headers().getFirst("TTL")).isEqualTo("180");
    }

    @Test
    void onlyTheOwnerHearsTheirAlerts() throws Exception {
        String asha = register("asha@example.com");
        String ravi = register("ravi@example.com");
        subscribe(asha, endpoint("/devices/asha"), new Browser());
        subscribe(ravi, endpoint("/devices/ravi"), new Browser());
        next();
        next();

        notifications.send(me(ravi), NotificationKind.HELD, "Your hold has started", "C1-D12 is yours.", null);

        assertThat(next().path()).isEqualTo("/devices/ravi");
        assertThat(deliveries.poll(500, TimeUnit.MILLISECONDS)).isNull();
    }

    @Test
    void aDeviceThePushServiceForgotIsRemoved() throws Exception {
        String token = register("asha@example.com");
        subscribe(token, endpoint("/devices/gone"), new Browser());
        next();

        long left = 1;
        for (int i = 0; i < 50 && left > 0; i++) {
            Thread.sleep(100);
            left = jdbc.queryForObject("select count(*) from push_subscription where endpoint like '%/gone'", Long.class);
        }
        assertThat(left).isZero();
    }

    @Test
    void turningAlertsOffStopsThem() throws Exception {
        String token = register("asha@example.com");
        String endpoint = endpoint("/devices/laptop");
        subscribe(token, endpoint, new Browser());
        next();

        ResponseEntity<Void> off = rest.exchange("/api/push/subscriptions?endpoint={e}", HttpMethod.DELETE,
                withToken(token), Void.class, endpoint);
        notifications.send(me(token), NotificationKind.HELD, "Your hold has started", "L1-A03 is yours.", null);

        assertThat(off.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(deliveries.poll(500, TimeUnit.MILLISECONDS)).isNull();
    }

    @Test
    void refusesStrangersAndAnythingButAPushService() {
        String token = register("asha@example.com");

        assertThat(subscribe(null, endpoint("/devices/x"), new Browser()).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        // The API POSTs to this URL, so it must not be pointable at internal or arbitrary hosts.
        assertThat(subscribe(token, "http://169.254.169.254/latest/meta-data", new Browser()).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(subscribe(token, "http://user@localhost:" + pushPort() + "/x", new Browser()).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        Browser bad = new Browser();
        bad.publicKey[64] ^= 1;
        assertThat(subscribe(token, endpoint("/devices/x"), bad).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    /** A subscribed browser: its key pair and auth secret, and the decryption it would do. */
    private final class Browser {
        final KeyPair keys = WebPushCrypto.newKeyPair();
        final byte[] publicKey = WebPushCrypto.encodePoint((ECPublicKey) keys.getPublic());
        final byte[] auth = new byte[16];

        Browser() {
            Arrays.fill(auth, (byte) 42);
        }

        JsonNode read(Delivery delivery) throws Exception {
            return json.readTree(WebPushCryptoTest.decrypt(delivery.body(), keys.getPrivate(), publicKey, auth));
        }
    }

    private ResponseEntity<JsonNode> subscribe(String token, String endpoint, Browser browser) {
        Map<String, Object> body = Map.of("endpoint", endpoint, "keys", Map.of(
                "p256dh", WebPushCrypto.base64Url(browser.publicKey), "auth", WebPushCrypto.base64Url(browser.auth)));
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return rest.postForEntity("/api/push/subscriptions", new HttpEntity<>(body, headers), JsonNode.class);
    }

    private Delivery next() throws InterruptedException {
        Delivery delivery = deliveries.poll(10, TimeUnit.SECONDS);
        assertThat(delivery).as("a push delivery").isNotNull();
        return delivery;
    }

    private String publicKey() {
        return rest.getForObject("/api/push/public-key", JsonNode.class).get("publicKey").asText();
    }

    private int pushPort() {
        return pushService.getAddress().getPort();
    }

    private String endpoint(String path) {
        return "http://localhost:" + pushPort() + path;
    }

    private String register(String email) {
        return rest.postForEntity("/api/auth/register",
                Map.of("email", email, "password", "correct horse", "displayName", "Driver"), JsonNode.class)
                .getBody().get("token").asText();
    }

    private long me(String token) {
        return rest.exchange("/api/auth/me", HttpMethod.GET, withToken(token), JsonNode.class).getBody()
                .get("id").asLong();
    }

    private static HttpEntity<Void> withToken(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return new HttpEntity<>(headers);
    }
}
