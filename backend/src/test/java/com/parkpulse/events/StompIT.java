package com.parkpulse.events;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkpulse.garage.GarageDtos.GarageSummaryResponse;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.support.PostgresIntegrationTest;
import java.lang.reflect.Type;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

/** A published space event reaches a real STOMP client over the native WebSocket at /ws. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class StompIT extends PostgresIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private SpaceEventPublisher publisher;

    @Autowired
    private ObjectMapper objectMapper;

    private WebSocketStompClient client;
    private StompSession session;

    @BeforeEach
    void connect() throws Exception {
        client = new WebSocketStompClient(new StandardWebSocketClient());
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(objectMapper);
        client.setMessageConverter(converter);
        session = client.connectAsync("ws://localhost:" + port + "/ws", new StompSessionHandlerAdapter() {
        }).get(10, TimeUnit.SECONDS);
    }

    @AfterEach
    void disconnect() {
        if (session != null && session.isConnected()) {
            session.disconnect();
        }
        client.stop();
    }

    @Test
    void aPublishedEventArrivesOnTheLevelTopic() throws Exception {
        BlockingQueue<SpaceUpdate> received = subscribe("/topic/levels/1/spaces", SpaceUpdate.class);
        Instant at = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        SpaceEvent event = new SpaceEvent(3L, 1L, 1L, "L1-A03", SpaceStatus.OCCUPIED, at);

        SpaceUpdate update = publishUntilReceived(event, received);

        assertThat(update).isEqualTo(new SpaceUpdate(3L, "L1-A03", SpaceStatus.OCCUPIED, at));
    }

    @Test
    void aChangeAlsoTriggersAThrottledSummaryForTheGarage() throws Exception {
        BlockingQueue<GarageSummaryResponse> summaries =
                subscribe("/topic/garages/1/summary", GarageSummaryResponse.class);
        SpaceEvent event = new SpaceEvent(3L, 1L, 1L, "L1-A03", SpaceStatus.FREE, Instant.now());

        GarageSummaryResponse summary = publishUntilReceived(event, summaries);

        assertThat(summary.garageId()).isEqualTo(1L);
        assertThat(summary.totals().total()).isEqualTo(120);
    }

    @Test
    void theWebSocketHandshakeHonoursTheCorsOriginList() throws Exception {
        WebSocketHttpHeaders allowed = new WebSocketHttpHeaders();
        allowed.setOrigin("http://localhost:5173");
        StompSession fromFrontend = client.connectAsync(url(), allowed, new StompSessionHandlerAdapter() {
        }).get(10, TimeUnit.SECONDS);
        assertThat(fromFrontend.isConnected()).isTrue();
        fromFrontend.disconnect();

        WebSocketHttpHeaders unknown = new WebSocketHttpHeaders();
        unknown.setOrigin("https://evil.example");
        assertThatThrownBy(() -> client.connectAsync(url(), unknown, new StompSessionHandlerAdapter() {
        }).get(10, TimeUnit.SECONDS)).isInstanceOf(ExecutionException.class);
    }

    private String url() {
        return "ws://localhost:" + port + "/ws";
    }

    /** SUBSCRIBE is asynchronous, so keep publishing until the subscription is live and a message lands. */
    private <T> T publishUntilReceived(SpaceEvent event, BlockingQueue<T> queue) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            publisher.publish(event);
            T message = queue.poll(500, TimeUnit.MILLISECONDS);
            if (message != null) {
                return message;
            }
        }
        throw new AssertionError("no STOMP message received within 10 s");
    }

    private <T> BlockingQueue<T> subscribe(String topic, Class<T> type) {
        BlockingQueue<T> queue = new LinkedBlockingQueue<>();
        session.subscribe(topic, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return type;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                queue.add(type.cast(payload));
            }
        });
        return queue;
    }
}
