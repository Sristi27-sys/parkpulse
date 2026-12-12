package com.parkpulse.events;

/**
 * Publishes space status changes to whoever relays them to browsers.
 *
 * <p>Two implementations hide a real deployment choice: {@link InMemorySpaceEventPublisher}
 * (default, a single instance such as the free Render service) and {@link KafkaSpaceEventPublisher}
 * (profile {@code kafka}). Either way, an event published inside a transaction is only delivered
 * if that transaction commits.
 */
public interface SpaceEventPublisher {

    void publish(SpaceEvent event);
}
