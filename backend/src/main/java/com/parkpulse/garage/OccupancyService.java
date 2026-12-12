package com.parkpulse.garage;

import com.parkpulse.common.ConflictException;
import com.parkpulse.common.NotFoundException;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Handles sensor readings for unreserved cars. A reserved space is never taken here: when the car
 * holding the reservation arrives, {@code ReservationService#fulfil} handles it instead.
 */
@Service
public class OccupancyService {

    private final SpaceRepository spaces;
    private final SpaceStatusRecorder recorder;

    public OccupancyService(SpaceRepository spaces, SpaceStatusRecorder recorder) {
        this.spaces = spaces;
        this.recorder = recorder;
    }

    @Transactional
    public void carArrived(Long spaceId, Instant at) {
        Space space = find(spaceId);
        if (space.getStatus() != SpaceStatus.FREE) {
            throw new ConflictException("Space " + space.getCode() + " is " + space.getStatus() + ", not FREE");
        }
        recorder.change(space, SpaceStatus.OCCUPIED, at, OccupancyEventType.ARRIVED);
    }

    @Transactional
    public void carLeft(Long spaceId, Instant at) {
        Space space = find(spaceId);
        if (space.getStatus() != SpaceStatus.OCCUPIED) {
            throw new ConflictException("Space " + space.getCode() + " is " + space.getStatus() + ", not OCCUPIED");
        }
        recorder.change(space, SpaceStatus.FREE, at, OccupancyEventType.LEFT);
    }

    private Space find(Long spaceId) {
        return spaces.findById(spaceId).orElseThrow(() -> new NotFoundException("Space", spaceId));
    }
}
