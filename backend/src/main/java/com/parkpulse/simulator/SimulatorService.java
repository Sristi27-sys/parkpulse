package com.parkpulse.simulator;

import com.parkpulse.cluster.JobLeader;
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
 *
 * <p>With several API copies only the {@link JobLeader} ticks, and the settings live in the database
 * ({@link SimulatorSettingsStore}), so an admin change on any copy reaches whichever copy is ticking.
 */
@Service
public class SimulatorService {

    private static final Logger log = LoggerFactory.getLogger(SimulatorService.class);
    private static final long TICK_MS = 250;
    private static final int MAX_EVENTS_PER_TICK = 10;
    /** Re-read the shared settings every 20 ticks (5 s). */
    private static final int TICKS_PER_REFRESH = 20;

    private final SimulatorEngine engine;
    private final Clock clock;
    private final SimulatorSettingsStore store;
    private final JobLeader leader;
    private final AtomicReference<SimulatorSettings> settings;
    private double owed;
    private int sinceRefresh;

    public SimulatorService(SimulatorEngine engine, Clock clock, AppProperties properties,
            SimulatorSettingsStore store, JobLeader leader) {
        this.engine = engine;
        this.clock = clock;
        this.store = store;
        this.leader = leader;
        AppProperties.Simulator initial = properties.simulator();
        this.settings = new AtomicReference<>(new SimulatorSettings(initial.enabled(), initial.eventsPerSecond()));
    }

    /** The shared settings if an admin has set them, else this copy's configured defaults. */
    public SimulatorSettings settings() {
        refresh();
        return settings.get();
    }

    public SimulatorSettings update(SimulatorSettings newSettings) {
        store.save(newSettings);
        settings.set(newSettings);
        log.info("Simulator {} at {} events/sec",
                newSettings.enabled() ? "enabled" : "paused", newSettings.eventsPerSecond());
        return newSettings;
    }

    @Scheduled(fixedRate = TICK_MS)
    public synchronized void tick() {
        if (!leader.isLeader()) {
            owed = 0;
            sinceRefresh = 0;
            return;
        }
        if (sinceRefresh++ % TICKS_PER_REFRESH == 0) {
            refresh();
        }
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

    private void refresh() {
        try {
            store.load().ifPresent(settings::set);
        } catch (RuntimeException ex) {
            // Keep the last known settings; the next refresh tries again.
            log.debug("Could not read simulator settings: {}", ex.getMessage());
        }
    }
}
