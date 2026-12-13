package com.parkpulse.cluster;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Picks the one API copy that runs the jobs which must not run twice: reservation holds and
 * expiries, and the sensor simulator.
 *
 * <p>Each copy keeps its own database connection (outside the pool) and tries to take a PostgreSQL
 * session advisory lock on it. Whoever holds the lock is the leader. If the leader stops or loses
 * its connection, PostgreSQL drops the lock and another copy takes it within one check.
 */
@Component
public class JobLeader implements DisposableBean {

    /** Any fixed number works; every copy must use the same one. ASCII for "ParkPuls". */
    static final long LOCK_KEY = 0x5061726b50756c73L;

    private static final Logger log = LoggerFactory.getLogger(JobLeader.class);

    private final DataSourceProperties database;
    private final long lockKey;
    private Connection connection;
    private volatile boolean leader;

    @Autowired
    public JobLeader(DataSourceProperties database) {
        this(database, LOCK_KEY);
    }

    /** For tests, which use their own key so the running app's leader does not interfere. */
    JobLeader(DataSourceProperties database, long lockKey) {
        this.database = database;
        this.lockKey = lockKey;
    }

    /** True while this copy holds the lock. */
    public boolean isLeader() {
        return leader;
    }

    @Scheduled(initialDelay = 0, fixedDelayString = "${app.cluster.leader-check-ms:10000}")
    public synchronized void check() {
        try {
            if (connection == null || !connection.isValid(2)) {
                drop();
                connection = DriverManager.getConnection(
                        database.determineUrl(), database.determineUsername(), database.determinePassword());
            }
            if (!leader && tryLock(connection, lockKey)) {
                leader = true;
                log.info("This API copy now runs the scheduled jobs");
            }
        } catch (SQLException ex) {
            log.warn("Could not check job leadership: {}", ex.getMessage());
            drop();
        }
    }

    /** Lets another copy take over, e.g. on shutdown. */
    public synchronized void release() {
        drop();
    }

    @Override
    public void destroy() {
        release();
    }

    private static boolean tryLock(Connection connection, long key) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement("select pg_try_advisory_lock(?)")) {
            statement.setLong(1, key);
            try (ResultSet result = statement.executeQuery()) {
                return result.next() && result.getBoolean(1);
            }
        }
    }

    private void drop() {
        if (leader) {
            log.info("This API copy no longer runs the scheduled jobs");
        }
        leader = false;
        if (connection != null) {
            try {
                connection.close(); // closing the session releases the lock
            } catch (SQLException ignored) {
                // already gone
            }
            connection = null;
        }
    }
}
