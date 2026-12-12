package com.parkpulse.events;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.parkpulse.garage.SpaceStatus;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class KafkaSpaceEventPublisherTest {

    @SuppressWarnings("unchecked")
    private final KafkaTemplate<String, SpaceEvent> kafka = mock(KafkaTemplate.class);
    private final KafkaSpaceEventPublisher publisher = new KafkaSpaceEventPublisher(kafka);
    private final SpaceEvent event =
            new SpaceEvent(7L, 1L, 1L, "L1-A07", SpaceStatus.OCCUPIED, Instant.parse("2026-12-12T09:00:00Z"));

    @AfterEach
    void clearSynchronization() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void outsideATransactionTheEventIsSentRightAwayKeyedBySpace() {
        publisher.publish(event);

        verify(kafka).send(KafkaTopics.SPACE_EVENTS, "7", event);
    }

    @Test
    void insideATransactionTheEventIsSentOnlyAfterCommit() {
        TransactionSynchronizationManager.initSynchronization();

        publisher.publish(event);
        verify(kafka, never()).send(anyString(), anyString(), any());

        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        verify(kafka).send(KafkaTopics.SPACE_EVENTS, "7", event);
    }

    @Test
    void aRolledBackTransactionSendsNothing() {
        TransactionSynchronizationManager.initSynchronization();

        publisher.publish(event);
        TransactionSynchronizationManager.getSynchronizations()
                .forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));

        verify(kafka, never()).send(anyString(), anyString(), any());
    }
}
