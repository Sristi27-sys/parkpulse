package com.parkpulse.events;

import com.parkpulse.garage.SpaceStatus;
import java.time.Instant;

/** Payload on {@code /topic/levels/{levelId}/spaces}. */
public record SpaceUpdate(Long spaceId, String code, SpaceStatus status, Instant at) {
}
