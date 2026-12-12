package com.parkpulse.events;

import org.springframework.context.annotation.Profile;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/**
 * Relays {@value KafkaTopics#SPACE_EVENTS} to STOMP. Every API instance uses its own consumer group
 * (see {@code application-kafka.yml}) so each one forwards every event to its own WebSocket clients.
 */
@Component
@Profile("kafka")
public class KafkaSpaceEventListener {

    private final StompSpaceEventRelay relay;

    public KafkaSpaceEventListener(StompSpaceEventRelay relay) {
        this.relay = relay;
    }

    @KafkaListener(topics = KafkaTopics.SPACE_EVENTS)
    public void onSpaceEvent(SpaceEvent event) {
        relay.relay(event);
    }
}
