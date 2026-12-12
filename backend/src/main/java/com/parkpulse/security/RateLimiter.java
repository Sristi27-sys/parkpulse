package com.parkpulse.security;

import java.time.Clock;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * Fixed one-minute windows per key (rule + client address), kept in memory: enough for a single
 * API instance. A key's count resets when the minute rolls over.
 */
public class RateLimiter {

    static final long WINDOW_MS = 60_000;
    /** Above this many tracked keys, finished windows are dropped so the map cannot grow forever. */
    static final int PRUNE_THRESHOLD = 10_000;

    public record Decision(boolean allowed, long retryAfterSeconds) {
    }

    private record Window(long start, int count) {
    }

    private final ConcurrentMap<String, Window> windows = new ConcurrentHashMap<>();
    private final Clock clock;

    public RateLimiter(Clock clock) {
        this.clock = clock;
    }

    public Decision tryAcquire(String key, int limit) {
        long now = clock.millis();
        long windowStart = now - Math.floorMod(now, WINDOW_MS);
        Window window = windows.compute(key, (k, old) ->
                old == null || old.start() != windowStart ? new Window(windowStart, 1)
                        : new Window(windowStart, old.count() + 1));
        if (windows.size() > PRUNE_THRESHOLD) {
            windows.values().removeIf(w -> w.start() < windowStart);
        }
        if (window.count() <= limit) {
            return new Decision(true, 0);
        }
        long retryAfterMs = windowStart + WINDOW_MS - now;
        return new Decision(false, Math.max(1, (retryAfterMs + 999) / 1000));
    }

    int trackedKeys() {
        return windows.size();
    }
}
