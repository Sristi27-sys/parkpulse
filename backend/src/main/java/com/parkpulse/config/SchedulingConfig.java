package com.parkpulse.config;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/**
 * Scheduling for the simulator, the reservation expiry job and the summary broadcaster.
 *
 * <p>The bean is named {@code taskScheduler} so {@code @Scheduled} methods use it rather than the
 * STOMP broker's own heartbeat scheduler.
 */
@Configuration
@EnableScheduling
public class SchedulingConfig {

    @Bean
    ThreadPoolTaskScheduler taskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(3);
        scheduler.setThreadNamePrefix("parkpulse-sched-");
        return scheduler;
    }

    /** Injected wherever "now" matters, so tests can pin time. */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
