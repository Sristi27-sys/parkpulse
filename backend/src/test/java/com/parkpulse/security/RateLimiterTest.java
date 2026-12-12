package com.parkpulse.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class RateLimiterTest {

    /** A clock the test moves by hand. */
    private static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration by) {
            now = now.plus(by);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }
    }

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-12T10:00:15Z"));
    private final RateLimiter limiter = new RateLimiter(clock);

    @Test
    void allowsUpToTheLimitThenRefusesUntilTheMinuteRollsOver() {
        for (int i = 0; i < 3; i++) {
            assertThat(limiter.tryAcquire("auth:1.2.3.4", 3).allowed()).isTrue();
        }
        RateLimiter.Decision refused = limiter.tryAcquire("auth:1.2.3.4", 3);
        assertThat(refused.allowed()).isFalse();
        assertThat(refused.retryAfterSeconds()).isEqualTo(45);

        clock.advance(Duration.ofSeconds(45));
        assertThat(limiter.tryAcquire("auth:1.2.3.4", 3).allowed()).isTrue();
    }

    @Test
    void countsEachAddressAndRuleSeparately() {
        assertThat(limiter.tryAcquire("auth:1.2.3.4", 1).allowed()).isTrue();
        assertThat(limiter.tryAcquire("auth:1.2.3.4", 1).allowed()).isFalse();
        assertThat(limiter.tryAcquire("auth:5.6.7.8", 1).allowed()).isTrue();
        assertThat(limiter.tryAcquire("write:1.2.3.4", 1).allowed()).isTrue();
    }

    @Test
    void retryAfterIsAtLeastOneSecond() {
        clock.advance(Duration.ofMillis(44_900)); // 10:00:59.900
        limiter.tryAcquire("k", 0);
        assertThat(limiter.tryAcquire("k", 0).retryAfterSeconds()).isEqualTo(1);
    }

    @Test
    void dropsFinishedWindowsWhenManyAddressesAreTracked() {
        for (int i = 0; i <= RateLimiter.PRUNE_THRESHOLD; i++) {
            limiter.tryAcquire("write:" + i, 30);
        }
        clock.advance(Duration.ofMinutes(1));
        limiter.tryAcquire("write:new", 30);
        assertThat(limiter.trackedKeys()).isEqualTo(1);
    }
}
