package com.parkpulse.monitoring;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.MultiGauge;
import io.micrometer.core.instrument.Tags;
import java.util.List;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** {@code parkpulse_spaces{garage, status}}: free, occupied and reserved spaces, refreshed every 30 s. */
@Component
public class SpaceGauges {

    private final JdbcClient jdbc;
    private final MultiGauge spaces;

    public SpaceGauges(JdbcClient jdbc, MeterRegistry registry) {
        this.jdbc = jdbc;
        this.spaces = MultiGauge.builder("parkpulse.spaces")
                .description("Spaces by status")
                .register(registry);
    }

    @Scheduled(initialDelay = 5_000, fixedDelay = 30_000)
    public void refresh() {
        List<MultiGauge.Row<?>> rows = jdbc.sql("""
                        select l.garage_id, s.status, count(*)
                        from space s join level l on l.id = s.level_id
                        group by l.garage_id, s.status""")
                .<MultiGauge.Row<?>>query((rs, n) -> MultiGauge.Row.of(
                        Tags.of("garage", Long.toString(rs.getLong(1)),
                                "status", rs.getString(2).toLowerCase(Locale.ROOT)),
                        rs.getLong(3)))
                .list();
        spaces.register(rows, true);
    }
}
