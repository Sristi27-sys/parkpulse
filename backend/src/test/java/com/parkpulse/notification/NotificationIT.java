package com.parkpulse.notification;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkpulse.reservation.ReservationExpiryJob;
import com.parkpulse.support.PostgresIntegrationTest;
import java.lang.reflect.Type;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

/** Booking alerts end to end: the expiry job writes them, the inbox lists them, STOMP pushes them. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class NotificationIT extends PostgresIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ReservationExpiryJob job;

    @Autowired
    private NotificationService notifications;

    @Autowired
    private ObjectMapper objectMapper;

    private final List<WebSocketStompClient> clients = new ArrayList<>();

    @BeforeEach
    void reset() {
        resetBookings(jdbc);
        jdbc.update("delete from app_user where role = 'USER'");
    }

    @AfterEach
    void cleanUp() {
        clients.forEach(WebSocketStompClient::stop);
        resetBookings(jdbc);
    }

    @Test
    void aSignedInDriverHearsWhenTheHoldStartsEndsSoonAndExpires() {
        String token = register("asha@example.com");
        Instant startsAt = Instant.now().plus(2, ChronoUnit.HOURS);
        long id = reserve(freeSpaceId(jdbc, 0), token, startsAt).get("id").asLong();
        assertThat(inbox(token)).isEmpty();

        // The start comes within the hold lead.
        jdbc.update("update reservation set starts_at = now() + interval '5 minutes' where id = ?", id);
        job.holdDue();
        assertThat(inboxUntil(token, kinds -> kinds.contains("HELD"))).containsExactly("HELD");

        jdbc.update("update reservation set starts_at = now() - interval '5 minutes', "
                + "expires_at = now() + interval '90 seconds' where id = ?", id);
        job.warnExpiring();
        job.warnExpiring(); // only once
        assertThat(inboxUntil(token, kinds -> kinds.contains("EXPIRING"))).containsExactly("EXPIRING", "HELD");

        jdbc.update("update reservation set expires_at = now() - interval '1 second' where id = ?", id);
        job.expireDue();
        assertThat(inboxUntil(token, kinds -> kinds.contains("EXPIRED"))).first().isEqualTo("EXPIRED");
        JsonNode inbox = inbox(token);
        assertThat(inbox.get(0).get("kind").asText()).isEqualTo("EXPIRED");
        assertThat(inbox.get(0).get("reservationId").asLong()).isEqualTo(id);
        assertThat(inbox.get(0).get("read").asBoolean()).isFalse();

        ResponseEntity<Void> read = rest.exchange("/api/notifications/read", HttpMethod.POST,
                withToken(token), Void.class);
        assertThat(read.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        inbox(token).forEach(n -> assertThat(n.get("read").asBoolean()).isTrue());
    }

    @Test
    void guestsHaveNoInbox() {
        assertThat(rest.getForEntity("/api/notifications", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void aNotificationIsPushedOnlyToItsOwnersSessions() throws Exception {
        String asha = register("asha@example.com");
        String ravi = register("ravi@example.com");
        long ashaId = me(asha);
        BlockingQueue<NotificationResponse> toAsha = subscribeQueue(connect(asha));
        BlockingQueue<NotificationResponse> toRavi = subscribeQueue(connect(ravi));

        // SUBSCRIBE is asynchronous: keep sending until the subscription is live.
        NotificationResponse received = null;
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (received == null && System.nanoTime() < deadline) {
            notifications.send(ashaId, NotificationKind.HELD, "Space L1-A01 is held for you", "Test", null);
            received = toAsha.poll(500, TimeUnit.MILLISECONDS);
        }

        assertThat(received).isNotNull();
        assertThat(received.title()).isEqualTo("Space L1-A01 is held for you");
        assertThat(toRavi.poll(500, TimeUnit.MILLISECONDS)).isNull();
    }

    @Test
    void subscribingToAnotherDestinationClosesTheSession() throws Exception {
        StompSession session = connect(null);
        session.subscribe("/queue/notifications", new StompSessionHandlerAdapter() {
        });

        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (session.isConnected() && System.nanoTime() < deadline) {
            Thread.sleep(100);
        }
        assertThat(session.isConnected()).isFalse();
    }

    private StompSession connect(String token) throws Exception {
        WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(objectMapper);
        client.setMessageConverter(converter);
        clients.add(client);
        StompHeaders connectHeaders = new StompHeaders();
        if (token != null) {
            connectHeaders.add("Authorization", "Bearer " + token);
        }
        return client.connectAsync("ws://localhost:" + port + "/ws", new WebSocketHttpHeaders(), connectHeaders,
                new StompSessionHandlerAdapter() {
                }).get(10, TimeUnit.SECONDS);
    }

    private static BlockingQueue<NotificationResponse> subscribeQueue(StompSession session) {
        BlockingQueue<NotificationResponse> queue = new LinkedBlockingQueue<>();
        session.subscribe("/user/queue/notifications", new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return NotificationResponse.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                queue.add((NotificationResponse) payload);
            }
        });
        return queue;
    }

    private String register(String email) {
        JsonNode body = rest.postForEntity("/api/auth/register",
                Map.of("email", email, "password", "correct horse", "displayName", "Driver"), JsonNode.class)
                .getBody();
        return body.get("token").asText();
    }

    private long me(String token) {
        return rest.exchange("/api/auth/me", HttpMethod.GET, withToken(token), JsonNode.class).getBody()
                .get("id").asLong();
    }

    private JsonNode reserve(long spaceId, String token, Instant startsAt) {
        Map<String, Object> request = Map.of("spaceId", spaceId, "driverName", "Asha", "plate", "KA01AB1234",
                "minutes", 30, "startsAt", startsAt.toString());
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        ResponseEntity<JsonNode> response = rest.postForEntity("/api/reservations",
                new HttpEntity<>(request, headers), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return response.getBody();
    }

    private JsonNode inbox(String token) {
        ResponseEntity<JsonNode> response = rest.exchange("/api/notifications", HttpMethod.GET, withToken(token),
                JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    /** The background expiry job may get there first, so wait briefly for the expected inbox. */
    private List<String> inboxUntil(String token, Predicate<List<String>> done) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        List<String> kinds = kinds(inbox(token));
        while (!done.test(kinds) && System.nanoTime() < deadline) {
            kinds = kinds(inbox(token));
        }
        return kinds;
    }

    private static List<String> kinds(JsonNode inbox) {
        List<String> kinds = new ArrayList<>();
        inbox.forEach(n -> kinds.add(n.get("kind").asText()));
        return kinds;
    }

    private static HttpEntity<Void> withToken(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return new HttpEntity<>(headers);
    }
}
