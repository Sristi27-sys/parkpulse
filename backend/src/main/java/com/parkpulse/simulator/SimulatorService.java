package com.parkpulse.simulator;

import com.parkpulse.config.AppProperties;
import java.time.Clock;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Runs the {@link SimulatorEngine} at the configured rate. Ticks every 250 ms and carries the
 * fractional remainder over, so 2 events/sec really averages 2 events/sec.
 */
@Service
public class SimulatorService {

    private static final Logger log = LoggerFactory.getLogger(SimulatorService.class);
    private static final long TICK_MS = 250;
    private static final int MAX_EVENTS_PER_TICK = 10;

    private final SimulatorEngine engine;
    private final Clock clock;
    private final AtomicReference<SimulatorSettings> settings;
    private double owed;

    public SimulatorService(SimulatorEngine engine, Clock clock, AppProperties properties) {
        this.engine = engine;
        this.clock = clock;
        AppProperties.Simulator initial = properties.simulator();
        this.settings = new AtomicReference<>(new SimulatorSettings(initial.enabled(), initial.eventsPerSecond()));
    }

    public SimulatorSettings settings() {
        return settings.get();
    }

    public SimulatorSettings update(SimulatorSettings newSettings) {
        settings.set(newSettings);
        log.info("Simulator {} at {} events/sec",
                newSettings.enabled() ? "enabled" : "paused", newSettings.eventsPerSecond());
        return newSettings;
    }

    @Scheduled(fixedRate = TICK_MS)
    public synchronized void tick() {
        SimulatorSettings current = settings.get();
        if (!current.enabled()) {
            owed = 0;
            return;
        }
        owed += current.eventsPerSecond() * TICK_MS / 1000.0;
        int due = (int) Math.min(Math.floor(owed), MAX_EVENTS_PER_TICK);
        owed -= Math.floor(owed);
        for (int i = 0; i < due; i++) {
            try {
                engine.step(clock.instant());
            } catch (RuntimeException ex) {
                // A user reserved the same space at the same moment, or the DB blipped: skip this event.
                log.debug("Simulator step skipped: {}", ex.getMessage());
            }
        }
    }
}
