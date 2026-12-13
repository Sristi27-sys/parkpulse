package com.parkpulse.push;

import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stored push subscriptions: one per browser, owned by a user. */
@Repository
class PushSubscriptions {

    record Stored(long id, long userId, String endpoint, String p256dh, String auth) {
    }

    private final JdbcClient jdbc;

    PushSubscriptions(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Saves the browser's subscription; a browser that signs in as someone else moves to them. */
    Stored save(long userId, String endpoint, String p256dh, String auth, Instant now) {
        return jdbc.sql("""
                insert into push_subscription (user_id, endpoint, p256dh, auth, created_at)
                values (:user, :endpoint, :p256dh, :auth, :now)
                on conflict (endpoint) do update
                   set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
                       created_at = excluded.created_at
                returning id, user_id, endpoint, p256dh, auth""")
                .param("user", userId)
                .param("endpoint", endpoint)
                .param("p256dh", p256dh)
                .param("auth", auth)
                .param("now", java.sql.Timestamp.from(now))
                .query(Stored.class)
                .single();
    }

    /** Keeps the user's newest {@code limit} devices. */
    int trim(long userId, int limit) {
        return jdbc.sql("""
                delete from push_subscription where user_id = :user and id not in (
                    select id from push_subscription where user_id = :user
                    order by created_at desc, id desc limit :limit)""")
                .param("user", userId)
                .param("limit", limit)
                .update();
    }

    List<Stored> forUser(long userId) {
        return jdbc.sql("select id, user_id, endpoint, p256dh, auth from push_subscription where user_id = :user")
                .param("user", userId)
                .query(Stored.class)
                .list();
    }

    int delete(long userId, String endpoint) {
        return jdbc.sql("delete from push_subscription where user_id = :user and endpoint = :endpoint")
                .param("user", userId)
                .param("endpoint", endpoint)
                .update();
    }

    void delete(long id) {
        jdbc.sql("delete from push_subscription where id = :id").param("id", id).update();
    }
}
