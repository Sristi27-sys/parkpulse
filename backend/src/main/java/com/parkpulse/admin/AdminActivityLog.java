package com.parkpulse.admin;

import com.parkpulse.account.Caller;
import io.swagger.v3.oas.annotations.media.Schema;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Repository;

/** The admin activity log ({@code admin_activity}): who changed what, newest first. */
@Repository
public class AdminActivityLog {

    public enum Action { RATES, DEMAND_PRICING, SIMULATOR, PASS_PRICE }

    @Schema(description = "One change an admin made")
    public record Entry(long id, Instant at, String actor, @Nullable Long garageId, @Nullable String garageName,
            Action action, String summary) {
    }

    private final JdbcClient jdbc;
    private final Clock clock;

    public AdminActivityLog(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Records a change; part of the caller's transaction, so a change that rolls back is not logged. */
    public void record(@Nullable Caller caller, @Nullable Long garageId, Action action, String summary) {
        jdbc.sql("""
                        insert into admin_activity (at, user_id, actor, garage_id, action, summary)
                        values (?, ?, ?, ?, ?, ?)""")
                .params(Timestamp.from(clock.instant()), caller == null ? null : caller.userId(),
                        caller == null || caller.displayName() == null ? "Unknown" : caller.displayName(),
                        garageId, action.name(), summary.length() > 400 ? summary.substring(0, 400) : summary)
                .update();
    }

    public List<Entry> recent(int limit) {
        return jdbc.sql("""
                        select a.id, a.at, a.actor, a.garage_id, g.name, a.action, a.summary
                        from admin_activity a left join garage g on g.id = a.garage_id
                        order by a.at desc, a.id desc
                        limit ?""")
                .param(limit)
                .query((rs, n) -> new Entry(rs.getLong(1), rs.getTimestamp(2).toInstant(), rs.getString(3),
                        rs.getObject(4, Long.class), rs.getString(5), Action.valueOf(rs.getString(6)),
                        rs.getString(7)))
                .list();
    }
}
