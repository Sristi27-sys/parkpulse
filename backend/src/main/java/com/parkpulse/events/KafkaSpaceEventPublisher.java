package com.parkpulse.events;

import org.springframework.context.annotation.Profile;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Kafka event bus (profile {@code kafka}): sends to {@value KafkaTopics#SPACE_EVENTS}, keyed by
 * space id so each space's events stay in order. {@link KafkaSpaceEventListener} relays them to STOMP.
 */
@Component
@Profile("kafka")
public class KafkaSpaceEventPublisher implements SpaceEventPublisher {

    private final KafkaTemplate<String, SpaceEvent> kafka;

    public KafkaSpaceEventPublisher(KafkaTemplate<String, SpaceEvent> kafka) {
        this.kafka = kafka;
    }

    @Override
    public void publish(SpaceEvent event) {
        Runnable send = () -> kafka.send(KafkaTopics.SPACE_EVENTS, String.valueOf(event.spaceId()), event);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send.run();
                }
            });
        } else {
            send.run();
        }
    }
}
