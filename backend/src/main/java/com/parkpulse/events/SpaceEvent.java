package com.parkpulse.events;

import com.parkpulse.garage.SpaceStatus;
import java.time.Instant;

/**
 * A space changed status. This is what travels on the event bus (in memory or on the
 * {@code space-events} Kafka topic); {@link SpaceUpdate} is the slimmer shape sent to browsers.
 */
public record SpaceEvent(Long spaceId, Long levelId, Long garageId, String code, SpaceStatus status, Instant at) {

    public SpaceUpdate toUpdate() {
        return new SpaceUpdate(spaceId, code, status, at);
    }
}
