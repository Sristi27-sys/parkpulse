package com.parkpulse.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.parkpulse.garage.OccupancyService;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.reservation.ReservationService;
import com.parkpulse.simulator.SimulatorEngine.Outcome;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class SimulatorEngineTest {

    /** 03:30 UTC is 09:00 in Asia/Kolkata: morning rush, target 85%. */
    private static final Instant MORNING_RUSH = Instant.parse("2026-12-12T03:30:00Z");

    private final SpaceRepository spaces = mock(SpaceRepository.class);
    private final OccupancyService occupancy = mock(OccupancyService.class);
    private final ReservationService reservations = mock(ReservationService.class);

    @BeforeEach
    void garageOf100() {
        when(spaces.count()).thenReturn(100L);
        when(spaces.findIdsByStatus(SpaceStatus.FREE)).thenReturn(List.of(1L, 2L, 3L));
        when(spaces.findIdsByStatus(SpaceStatus.OCCUPIED)).thenReturn(List.of(4L, 5L));
    }

    @Test
    void anEmptyGarageInRushHourGetsAnArrivalInAFreeSpace() {
        occupancy(10, 0);
        when(reservations.activeIdsStartedBy(any())).thenReturn(List.of());

        Outcome outcome = engine(0.5).step(MORNING_RUSH);

        assertThat(outcome).isEqualTo(Outcome.ARRIVED);
        verify(occupancy).carArrived(any(), any());
        verify(occupancy, never()).carLeft(anyLong(), any());
    }

    @Test
    void aFullGarageInRushHourMostlySeesDepartures() {
        occupancy(98, 0);

        Outcome outcome = engine(0.5).step(MORNING_RUSH);

        assertThat(outcome).isEqualTo(Outcome.LEFT);
        verify(occupancy).carLeft(any(), any());
    }

    @Test
    void reservedSpacesAreOnlyTakenByTheirReservedCar() {
        occupancy(10, 1);
        when(reservations.activeIdsStartedBy(any())).thenReturn(List.of(42L));

        // first draw: arrive; second draw (< 0.25): it is the reserved car
        Outcome outcome = engine(0.1).step(MORNING_RUSH);

        assertThat(outcome).isEqualTo(Outcome.RESERVED_CAR_ARRIVED);
        verify(reservations).fulfil(42L, MORNING_RUSH);
        verify(occupancy, never()).carArrived(any(), any());
    }

    @Test
    void aReservedCarIsOnlyExpectedAfterTheMinimumDriveTime() {
        occupancy(10, 1);
        when(reservations.activeIdsStartedBy(any())).thenReturn(List.of());

        engine(0.1).step(MORNING_RUSH);

        // Only reservations made at least 5 minutes ago are candidates for arrival...
        verify(reservations).activeIdsStartedBy(MORNING_RUSH.minus(SimulatorEngine.RESERVED_CAR_MIN_DRIVE));
        // ...so with none due, this arrival is an ordinary car in a FREE space.
        verify(reservations, never()).fulfil(anyLong(), any());
        verify(occupancy).carArrived(any(), any());
    }

    @Test
    void randomArrivalsPickFromFreeSpacesOnly() {
        occupancy(10, 1);
        when(reservations.activeIdsStartedBy(any())).thenReturn(List.of(42L));

        engine(0.4).step(MORNING_RUSH); // arrive, but not the reserved car (0.4 >= 0.25)

        verify(spaces).findIdsByStatus(SpaceStatus.FREE);
        verify(reservations, never()).fulfil(anyLong(), any());
    }

    private void occupancy(long occupied, long reserved) {
        when(spaces.countByStatus(SpaceStatus.OCCUPIED)).thenReturn(occupied);
        when(spaces.countByStatus(SpaceStatus.RESERVED)).thenReturn(reserved);
    }

    private SimulatorEngine engine(double everyDraw) {
        return new SimulatorEngine(spaces, occupancy, reservations, ZoneId.of("Asia/Kolkata"), fixed(everyDraw));
    }

    /** A "random" source that always returns the same draw, and index 0 for picks. */
    private static RandomGenerator fixed(double draw) {
        return new RandomGenerator() {
            @Override
            public long nextLong() {
                return 0;
            }

            @Override
            public double nextDouble() {
                return draw;
            }

            @Override
            public int nextInt(int bound) {
                return 0;
            }
        };
    }
}
