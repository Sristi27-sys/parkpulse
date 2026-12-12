package com.parkpulse.garage;

import com.parkpulse.events.SpaceEvent;
import com.parkpulse.events.SpaceEventPublisher;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The single place a space's status is changed. It flushes the change right away so a concurrent
 * update fails on the optimistic lock before anything else is written, records a sensor event when
 * a car arrives or leaves, and publishes the change (delivered only if the transaction commits).
 */
@Component
public class SpaceStatusRecorder {

    private final SpaceRepository spaces;
    private final OccupancyEventRepository occupancyEvents;
    private final SpaceEventPublisher publisher;

    public SpaceStatusRecorder(
            SpaceRepository spaces, OccupancyEventRepository occupancyEvents, SpaceEventPublisher publisher) {
        this.spaces = spaces;
        this.occupancyEvents = occupancyEvents;
        this.publisher = publisher;
    }

    /**
     * @param sensorEvent ARRIVED / LEFT for physical movements, or {@code null} for a booking change
     *                    (reserving, cancelling, expiring) where no car moved
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void change(Space space, SpaceStatus newStatus, Instant at, OccupancyEventType sensorEvent) {
        space.changeStatus(newStatus, at);
        spaces.saveAndFlush(space);
        if (sensorEvent != null) {
            occupancyEvents.save(new OccupancyEvent(space, sensorEvent, at));
        }
        Level level = space.getLevel();
        publisher.publish(new SpaceEvent(
                space.getId(), level.getId(), level.getGarage().getId(), space.getCode(), newStatus, at));
    }
}
