package com.parkpulse.reservation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.parkpulse.common.ConflictException;
import com.parkpulse.garage.OccupancyService;
import com.parkpulse.reservation.ReservationDtos.CreateReservationRequest;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import com.parkpulse.support.PostgresIntegrationTest;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

/** Reservation rules against the real database: lookup, cancel, expiry job and fulfilment. */
@SpringBootTest
class ReservationLifecycleIT extends PostgresIntegrationTest {

    @Autowired
    private ReservationService reservations;

    @Autowired
    private ReservationExpiryJob expiryJob;

    @Autowired
    private OccupancyService occupancy;

    @Autowired
    private JdbcTemplate jdbc;

    @AfterEach
    void cleanUp() {
        resetBookings(jdbc);
    }

    @Test
    void reservationsAreFoundByPlateHoweverItIsTyped() {
        long spaceId = freeSpaceId(jdbc, 1);
        reservations.reserve(new CreateReservationRequest(spaceId, "Asha", "UP16 AB 1234", 30));

        assertThat(reservations.findByPlate("up16-ab-1234"))
                .singleElement()
                .satisfies(r -> assertThat(r.plate()).isEqualTo("UP16AB1234"));
    }

    @Test
    void cancellingFreesTheSpace() {
        long spaceId = freeSpaceId(jdbc, 2);
        ReservationResponse created = reservations.reserve(new CreateReservationRequest(spaceId, "Asha", "UP16AB1234", 30));

        reservations.cancel(created.id());

        assertThat(statusOfReservation(created.id())).isEqualTo("CANCELLED");
        assertThat(statusOfSpace(spaceId)).isEqualTo("FREE");
    }

    @Test
    void theExpiryJobExpiresOverdueReservationsAndFreesTheirSpaces() {
        long spaceId = freeSpaceId(jdbc, 3);
        ReservationResponse created = reservations.reserve(new CreateReservationRequest(spaceId, "Asha", "UP16AB1234", 15));
        jdbc.update("update reservation set starts_at = now() - interval '20 minutes', "
                + "expires_at = now() - interval '5 minutes' where id = ?", created.id());

        expiryJob.expireDue();

        assertThat(statusOfReservation(created.id())).isEqualTo("EXPIRED");
        assertThat(statusOfSpace(spaceId)).isEqualTo("FREE");
    }

    @Test
    void onlyReservationsMadeBeforeTheCutOffAreDueForArrival() {
        ReservationResponse fresh = reservations.reserve(
                new CreateReservationRequest(freeSpaceId(jdbc, 6), "Asha", "UP16AB1234", 30));
        ReservationResponse older = reservations.reserve(
                new CreateReservationRequest(freeSpaceId(jdbc, 7), "Ravi", "DL01AA0001", 30));
        jdbc.update("update reservation set starts_at = starts_at - interval '10 minutes', "
                + "expires_at = expires_at - interval '10 minutes' where id = ?", older.id());

        assertThat(reservations.activeIdsStartedBy(Instant.now().minusSeconds(5 * 60)))
                .contains(older.id())
                .doesNotContain(fresh.id());
    }

    @Test
    void aReservedSpaceCannotBeTakenByAnotherCar() {
        long spaceId = freeSpaceId(jdbc, 4);
        reservations.reserve(new CreateReservationRequest(spaceId, "Asha", "UP16AB1234", 30));

        assertThatThrownBy(() -> occupancy.carArrived(spaceId, Instant.now()))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("RESERVED");
        assertThat(statusOfSpace(spaceId)).isEqualTo("RESERVED");
    }

    @Test
    void whenTheReservedCarArrivesTheReservationIsFulfilledAndTheArrivalRecorded() {
        long spaceId = freeSpaceId(jdbc, 5);
        ReservationResponse created = reservations.reserve(new CreateReservationRequest(spaceId, "Asha", "UP16AB1234", 30));
        long eventsBefore = arrivals(spaceId);

        reservations.fulfil(created.id(), Instant.now());

        assertThat(statusOfReservation(created.id())).isEqualTo("FULFILLED");
        assertThat(statusOfSpace(spaceId)).isEqualTo("OCCUPIED");
        assertThat(arrivals(spaceId)).isEqualTo(eventsBefore + 1);

        occupancy.carLeft(spaceId, Instant.now()); // put the space back for other tests
    }

    private String statusOfReservation(Long id) {
        return jdbc.queryForObject("select status from reservation where id = ?", String.class, id);
    }

    private String statusOfSpace(long id) {
        return jdbc.queryForObject("select status from space where id = ?", String.class, id);
    }

    private long arrivals(long spaceId) {
        Long count = jdbc.queryForObject(
                "select count(*) from occupancy_event where space_id = ? and type = 'ARRIVED'", Long.class, spaceId);
        return count == null ? 0 : count;
    }
}
