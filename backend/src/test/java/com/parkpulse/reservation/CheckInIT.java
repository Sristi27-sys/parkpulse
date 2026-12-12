package com.parkpulse.reservation;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CheckInIT extends PostgresIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private long space;

    @BeforeEach
    void reset() {
        resetBookings(jdbc);
        space = freeSpaceId(jdbc, 0);
    }

    /** The checked-in car drives off again, with a LEFT event so the sensor history stays consistent. */
    @AfterEach
    void freeTheSpace() {
        if (jdbc.update("update space set status = 'FREE', version = version + 1 "
                + "where id = ? and status = 'OCCUPIED'", space) == 1) {
            jdbc.update("insert into occupancy_event (space_id, type, occurred_at) values (?, 'LEFT', now())", space);
        }
        resetBookings(jdbc);
    }

    @Test
    void thePassLooksUpTheReservationAndCheckingInParksTheCar() {
        JsonNode created = rest.postForObject("/api/reservations", Map.of("spaceId", space, "driverName", "Asha",
                "plate", "UP16AB1234", "minutes", 30), JsonNode.class);
        String code = created.get("checkInCode").asText();
        assertThat(code).matches("[A-Z2-9]{8}");

        JsonNode found = rest.getForObject("/api/reservations/check-in/" + code.toLowerCase(), JsonNode.class);
        assertThat(found.get("id").asLong()).isEqualTo(created.get("id").asLong());

        JsonNode checkedIn = rest.postForObject("/api/reservations/check-in", Map.of("code", code), JsonNode.class);
        assertThat(checkedIn.get("status").asText()).isEqualTo("FULFILLED");
        assertThat(jdbc.queryForObject("select status from space where id = ?", String.class, space))
                .isEqualTo("OCCUPIED");
        assertThat(jdbc.queryForObject("select count(*) from occupancy_event where space_id = ? and type = 'ARRIVED' "
                + "and occurred_at > now() - interval '1 minute'", Integer.class, space)).isEqualTo(1);

        ResponseEntity<String> again = rest.postForEntity("/api/reservations/check-in", Map.of("code", code), String.class);
        assertThat(again.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void anUnknownCodeIsA404() {
        assertThat(rest.postForEntity("/api/reservations/check-in", Map.of("code", "ZZZZZZZZ"), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }
}
