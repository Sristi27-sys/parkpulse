package com.parkpulse.cluster;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.boot.test.context.SpringBootTest;

/** Two API copies against one database: exactly one runs the jobs, and the other takes over. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class JobLeaderIT extends PostgresIntegrationTest {

    private static final long TEST_KEY = 4242;

    @Autowired
    private DataSourceProperties database;

    @Autowired
    private JobLeader appLeader;

    @Test
    void exactlyOneCopyLeadsAndAnotherTakesOverWhenItStops() {
        JobLeader first = new JobLeader(database, TEST_KEY);
        JobLeader second = new JobLeader(database, TEST_KEY);
        try {
            first.check();
            second.check();
            assertThat(first.isLeader()).isTrue();
            assertThat(second.isLeader()).isFalse();

            first.check(); // stays leader
            assertThat(first.isLeader()).isTrue();

            first.release();
            second.check();
            assertThat(first.isLeader()).isFalse();
            assertThat(second.isLeader()).isTrue();
        } finally {
            first.release();
            second.release();
        }
    }

    @Test
    void aNewCopyWaitsWhileTheRunningAppLeads() {
        appLeader.check();

        // Another cached test context may hold the lock; whichever it is, one of them leads.
        JobLeader probe = new JobLeader(database);
        try {
            probe.check();
            assertThat(probe.isLeader()).isFalse();
        } finally {
            probe.release();
        }
    }
}
