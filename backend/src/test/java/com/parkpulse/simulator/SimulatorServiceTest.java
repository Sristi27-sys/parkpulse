package com.parkpulse.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.parkpulse.cluster.JobLeader;
import com.parkpulse.config.AppProperties;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class SimulatorServiceTest {

    private final SimulatorEngine engine = mock(SimulatorEngine.class);
    private final SimulatorSettingsStore store = mock(SimulatorSettingsStore.class);
    private final JobLeader leader = mock(JobLeader.class);

    @Test
    void twoEventsPerSecondMeansTwoStepsPerSecondOfTicks() {
        SimulatorService service = service(true, 2.0);

        tick(service, 8); // 8 x 250 ms = 2 s

        verify(engine, times(4)).step(any());
    }

    @Test
    void fractionalRatesCarryOverBetweenTicks() {
        SimulatorService service = service(true, 0.2);

        tick(service, 20); // 5 s at 0.2/s

        verify(engine, times(1)).step(any());
    }

    @Test
    void aPausedSimulatorDoesNothing() {
        SimulatorService service = service(false, 5.0);

        tick(service, 40);

        verify(engine, never()).step(any());
    }

    @Test
    void settingsCanBeChangedAtRuntime() {
        SimulatorService service = service(false, 2.0);
        service.update(new SimulatorSettings(true, 4.0));

        tick(service, 4); // 1 s

        verify(engine, times(4)).step(any());
    }

    @Test
    void aFailedStepDoesNotStopTheTick() {
        SimulatorService service = service(true, 8.0);
        when(engine.step(any())).thenThrow(new IllegalStateException("lost the race")).thenReturn(null);

        tick(service, 1);

        verify(engine, times(2)).step(any());
    }

    @Test
    void onlyTheLeaderTicks() {
        SimulatorService service = service(true, 4.0);
        when(leader.isLeader()).thenReturn(false);

        tick(service, 8);

        verify(engine, never()).step(any());
    }

    @Test
    void followsTheSharedSettingsAnotherCopySaved() {
        SimulatorService service = service(true, 4.0);
        when(store.load()).thenReturn(Optional.of(new SimulatorSettings(false, 4.0)));

        tick(service, 8);

        verify(engine, never()).step(any());
        assertThat(service.settings().enabled()).isFalse();
    }

    @Test
    void anUpdateIsSavedForTheOtherCopies() {
        SimulatorService service = service(true, 2.0);
        SimulatorSettings paused = new SimulatorSettings(false, 2.0);

        service.update(paused);

        verify(store).save(paused);
    }

    private SimulatorService service(boolean enabled, double rate) {
        AppProperties properties = new AppProperties(null, null, new AppProperties.Simulator(enabled, rate), null, null);
        when(leader.isLeader()).thenReturn(true);
        return new SimulatorService(engine, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC), properties, store, leader);
    }

    private static void tick(SimulatorService service, int times) {
        for (int i = 0; i < times; i++) {
            service.tick();
        }
    }
}
