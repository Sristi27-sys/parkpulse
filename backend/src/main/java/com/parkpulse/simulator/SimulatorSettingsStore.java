package com.parkpulse.simulator;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The one shared row of simulator settings, so every API copy follows the admin's last change. */
@Repository
public class SimulatorSettingsStore {

    private final JdbcClient jdbc;
    private final Clock clock;

    public SimulatorSettingsStore(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Empty until an admin first changes the settings. */
    public Optional<SimulatorSettings> load() {
        return jdbc.sql("select enabled, events_per_second from simulator_settings where id = 1")
                .query((rs, row) -> new SimulatorSettings(rs.getBoolean(1), rs.getDouble(2)))
                .optional();
    }

    public void save(SimulatorSettings settings) {
        jdbc.sql("""
                insert into simulator_settings (id, enabled, events_per_second, updated_at)
                values (1, :enabled, :rate, :at)
                on conflict (id) do update
                set enabled = excluded.enabled, events_per_second = excluded.events_per_second,
                    updated_at = excluded.updated_at
                """)
                .param("enabled", settings.enabled())
                .param("rate", settings.eventsPerSecond())
                .param("at", Timestamp.from(clock.instant()))
                .update();
    }
}
