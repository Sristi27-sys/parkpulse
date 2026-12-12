package com.parkpulse.simulator;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.parkpulse.config.AppProperties;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class SimulatorServiceTest {

    private final SimulatorEngine engine = mock(SimulatorEngine.class);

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

    private SimulatorService service(boolean enabled, double rate) {
        AppProperties properties = new AppProperties(null, null, new AppProperties.Simulator(enabled, rate), null, null);
        return new SimulatorService(engine, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC), properties);
    }

    private static void tick(SimulatorService service, int times) {
        for (int i = 0; i < times; i++) {
            service.tick();
        }
    }
}
