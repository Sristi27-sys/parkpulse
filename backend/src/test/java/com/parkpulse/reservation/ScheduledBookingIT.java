package com.parkpulse.reservation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

/** Booking ahead against PostgreSQL: the slot constraint, the API and the hold job. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ScheduledBookingIT extends PostgresIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ReservationExpiryJob job;

    private Long occupiedByTest;

    @BeforeEach
    void reset() {
        resetBookings(jdbc);
    }

    @AfterEach
    void freeTheSpaceTheTestFilled() {
        if (occupiedByTest != null) {
            jdbc.update("update space set status = 'FREE', version = version + 1 where id = ?", occupiedByTest);
        }
        resetBookings(jdbc);
    }

    @Test
    void theDatabaseRefusesTwoLiveBookingsOfOneSpaceWithOverlappingSlots() {
        long space = freeSpaceId(jdbc, 0);
        String insert = """
                insert into reservation (space_id, driver_name, plate, starts_at, expires_at, status, check_in_code)
                values (?, 'Test', 'UP16AB1234', now() + ?::interval, now() + ?::interval, ?,
                        upper(substr(md5(random()::text), 1, 8)))""";
        jdbc.update(insert, space, "2 hours", "3 hours", "SCHEDULED");
        // Back to back is fine, and a cancelled booking does not count.
        jdbc.update(insert, space, "3 hours", "4 hours", "SCHEDULED");
        jdbc.update(insert, space, "150 minutes", "200 minutes", "CANCELLED");

        assertThatThrownBy(() -> jdbc.update(insert, space, "150 minutes", "200 minutes", "SCHEDULED"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ex_reservation_space_slot");
    }

    @Test
    void booksALaterSlotListsItAndRefusesAnOverlap() {
        long space = freeSpaceId(jdbc, 0);
        Instant at = Instant.now().plus(Duration.ofHours(3)).truncatedTo(ChronoUnit.MINUTES);

        ResponseEntity<JsonNode> booked = book(space, at, 60);
        assertThat(booked.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(booked.getBody().get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(statusOfSpace(space)).isEqualTo("FREE");

        JsonNode slots = rest.getForObject("/api/reservations/space/" + space + "/slots", JsonNode.class);
        assertThat(slots).hasSize(1);
        assertThat(Instant.parse(slots.get(0).get("startsAt").asText())).isEqualTo(at);

        ResponseEntity<JsonNode> clash = book(space, at.plus(Duration.ofMinutes(30)), 60);
        assertThat(clash.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(clash.getBody().get("detail").asText()).contains("is already booked from");

        // Reserving the space for now is still fine: 30 minutes ends well before the slot.
        assertThat(book(space, null, 30).getStatusCode()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    void theJobHoldsAStartingBookingAndMovesItIfACarIsInItsSpace() {
        long free = freeSpaceId(jdbc, 0);
        long taken = freeSpaceId(jdbc, 1);
        long onTime = book(free, Instant.now().plus(Duration.ofHours(2)), 30).getBody().get("id").asLong();
        long displaced = book(taken, Instant.now().plus(Duration.ofHours(2)), 30).getBody().get("id").asLong();
        // Both slots now start in 5 minutes, and a car has parked in the second one's space.
        jdbc.update("update reservation set starts_at = now() + interval '5 minutes', "
                + "expires_at = now() + interval '35 minutes'");
        jdbc.update("update space set status = 'OCCUPIED', version = version + 1 where id = ?", taken);
        occupiedByTest = taken;

        job.holdDue();

        assertThat(statusOfReservation(onTime)).isEqualTo("ACTIVE");
        assertThat(statusOfSpace(free)).isEqualTo("RESERVED");

        Map<String, Object> moved = jdbc.queryForMap(
                "select r.status, r.moved_from_code, r.space_id, s.code, s.status as space_status "
                        + "from reservation r join space s on s.id = r.space_id where r.id = ?", displaced);
        assertThat(moved.get("status")).isEqualTo("ACTIVE");
        assertThat(((Number) moved.get("space_id")).longValue()).isNotIn(taken, free);
        assertThat(moved.get("space_status")).isEqualTo("RESERVED");
        assertThat(moved.get("moved_from_code"))
                .isEqualTo(jdbc.queryForObject("select code from space where id = ?", String.class, taken));
    }

    @Test
    void aScheduledBookingThatNeverStartedExpires() {
        long id = book(freeSpaceId(jdbc, 0), Instant.now().plus(Duration.ofHours(2)), 30).getBody().get("id").asLong();
        jdbc.update("update reservation set starts_at = now() - interval '40 minutes', "
                + "expires_at = now() - interval '10 minutes' where id = ?", id);

        job.expireDue();

        assertThat(statusOfReservation(id)).isEqualTo("EXPIRED");
    }

    private ResponseEntity<JsonNode> book(long spaceId, Instant startsAt, int minutes) {
        Map<String, Object> body = new java.util.HashMap<>(Map.of(
                "spaceId", spaceId, "driverName", "Asha", "plate", "UP16AB1234", "minutes", minutes));
        if (startsAt != null) {
            body.put("startsAt", startsAt.toString());
        }
        return rest.postForEntity("/api/reservations", body, JsonNode.class);
    }

    private String statusOfSpace(long id) {
        return jdbc.queryForObject("select status from space where id = ?", String.class, id);
    }

    private String statusOfReservation(long id) {
        return jdbc.queryForObject("select status from reservation where id = ?", String.class, id);
    }
}
