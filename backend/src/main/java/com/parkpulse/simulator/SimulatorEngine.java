package com.parkpulse.simulator;

import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.OccupancyService;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.reservation.ReservationService;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Random;
import java.util.random.RandomGenerator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Produces one sensor event at a time, always through the service layer so business rules apply:
 * it only parks in FREE spaces, never takes a RESERVED one, and lets reserved cars "arrive" through
 * {@link ReservationService#fulfil}.
 */
@Component
public class SimulatorEngine {

    /** Share of arrivals that are a reserved car turning up, while any reservation is due. */
    static final double RESERVED_ARRIVAL_SHARE = 0.25;

    /**
     * A driver who has just reserved still has to drive here: their car cannot "arrive" for the
     * first 5 minutes, so a new reservation stays visibly RESERVED rather than flipping to OCCUPIED
     * within a second during rush hour. Holds are at least 15 minutes, so every one can be fulfilled.
     */
    static final Duration RESERVED_CAR_MIN_DRIVE = Duration.ofMinutes(5);

    public enum Outcome { ARRIVED, RESERVED_CAR_ARRIVED, LEFT, NOTHING_TO_DO }

    private final SpaceRepository spaces;
    private final OccupancyService occupancy;
    private final ReservationService reservations;
    private final ZoneId zone;
    private final RandomGenerator random;

    @Autowired
    public SimulatorEngine(SpaceRepository spaces, OccupancyService occupancy, ReservationService reservations,
            AppProperties properties) {
        // Not RandomGenerator.getDefault(): its algorithm lives in the jdk.random module, which the
        // eclipse-temurin JRE image does not ship. java.util.Random is in java.base and thread-safe.
        this(spaces, occupancy, reservations, properties.timezone(), new Random());
    }

    SimulatorEngine(SpaceRepository spaces, OccupancyService occupancy, ReservationService reservations,
            ZoneId zone, RandomGenerator random) {
        this.spaces = spaces;
        this.occupancy = occupancy;
        this.reservations = reservations;
        this.zone = zone;
        this.random = random;
    }

    public Outcome step(Instant now) {
        long total = spaces.count();
        if (total == 0) {
            return Outcome.NOTHING_TO_DO;
        }
        long inUse = spaces.countByStatus(SpaceStatus.OCCUPIED) + spaces.countByStatus(SpaceStatus.RESERVED);
        double target = SimulatorWeighting.targetOccupancy(now.atZone(zone).getHour());
        double pArrive = SimulatorWeighting.arrivalProbability((double) inUse / total, target);

        return random.nextDouble() < pArrive ? arrive(now) : depart(now);
    }

    private Outcome arrive(Instant now) {
        List<Long> due = reservations.activeIdsStartedBy(now.minus(RESERVED_CAR_MIN_DRIVE));
        if (!due.isEmpty() && random.nextDouble() < RESERVED_ARRIVAL_SHARE) {
            reservations.fulfil(pick(due), now);
            return Outcome.RESERVED_CAR_ARRIVED;
        }
        List<Long> free = spaces.findIdsByStatus(SpaceStatus.FREE);
        if (free.isEmpty()) {
            return Outcome.NOTHING_TO_DO;
        }
        occupancy.carArrived(pick(free), now);
        return Outcome.ARRIVED;
    }

    private Outcome depart(Instant now) {
        List<Long> occupied = spaces.findIdsByStatus(SpaceStatus.OCCUPIED);
        if (occupied.isEmpty()) {
            return Outcome.NOTHING_TO_DO;
        }
        occupancy.carLeft(pick(occupied), now);
        return Outcome.LEFT;
    }

    private Long pick(List<Long> ids) {
        return ids.get(random.nextInt(ids.size()));
    }
}
