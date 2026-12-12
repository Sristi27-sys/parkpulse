package com.parkpulse.events;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Default event bus: Spring application events, relayed to STOMP after the transaction commits. */
@Component
@Profile("!kafka")
public class InMemorySpaceEventPublisher implements SpaceEventPublisher {

    private final ApplicationEventPublisher applicationEvents;
    private final StompSpaceEventRelay relay;

    public InMemorySpaceEventPublisher(ApplicationEventPublisher applicationEvents, StompSpaceEventRelay relay) {
        this.applicationEvents = applicationEvents;
        this.relay = relay;
    }

    @Override
    public void publish(SpaceEvent event) {
        applicationEvents.publishEvent(event);
    }

    /** Runs after commit; {@code fallbackExecution} also delivers events published outside a transaction. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    void onSpaceEvent(SpaceEvent event) {
        relay.relay(event);
    }
}
