package com.parkpulse.billing;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

/** Price, simulated payment, receipt and refund through the API, against PostgreSQL. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CheckoutIT extends PostgresIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void reset() {
        resetBookings(jdbc);
    }

    /** Prices differ by kind of space; these tests use the Rs 40/h standard rate. */
    private long freeStandardSpace() {
        return jdbc.queryForObject(
                "select id from space where status = 'FREE' and type = 'STANDARD' order by id limit 1", Long.class);
    }

    @Test
    void ratesAndAQuoteComeFromTheGarage() {
        JsonNode rates = rest.getForObject("/api/garages/1/rates", JsonNode.class);
        assertThat(rates).hasSize(3);

        long space = freeStandardSpace();
        JsonNode quote = rest.getForObject("/api/reservations/quote?spaceId=" + space + "&minutes=90", JsonNode.class);
        assertThat(quote.get("paisePerHour").asInt()).isEqualTo(4000);
        assertThat(quote.get("amountPaise").asInt()).isEqualTo(6000);
    }

    @Test
    void reservePayGetTheReceiptThenCancelForARefund() {
        long space = freeStandardSpace();
        JsonNode created = rest.postForObject("/api/reservations", Map.of("spaceId", space, "driverName", "Asha",
                "plate", "UP16AB1234", "minutes", 30), JsonNode.class);
        long id = created.get("id").asLong();
        assertThat(created.get("amountPaise").asInt()).isEqualTo(2000);
        assertThat(created.get("paymentStatus").asText()).isEqualTo("UNPAID");

        assertThat(rest.getForEntity("/api/reservations/" + id + "/receipt", String.class).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        JsonNode paid = rest.postForObject("/api/reservations/" + id + "/pay", Map.of("method", "UPI"), JsonNode.class);
        assertThat(paid.get("paymentStatus").asText()).isEqualTo("PAID");
        assertThat(paid.get("receiptNumber").asText()).matches("PP-\\d{8}-\\d{6}");

        ResponseEntity<String> twice =
                rest.postForEntity("/api/reservations/" + id + "/pay", Map.of("method", "CARD"), String.class);
        assertThat(twice.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

        JsonNode receipt = rest.getForObject("/api/reservations/" + id + "/receipt", JsonNode.class);
        assertThat(receipt.get("garageName").asText()).isEqualTo("Central Plaza");
        assertThat(receipt.get("totalPaise").asInt()).isEqualTo(2000);
        assertThat(receipt.get("gstPaise").asInt()).isEqualTo(305);
        assertThat(receipt.get("method").asText()).isEqualTo("UPI");

        rest.delete("/api/reservations/" + id);
        JsonNode afterCancel = rest.getForObject("/api/reservations/" + id + "/receipt", JsonNode.class);
        assertThat(afterCancel.get("paymentStatus").asText()).isEqualTo("REFUNDED");
    }

    @Test
    void anUnknownPaymentMethodIsRejected() {
        long space = freeStandardSpace();
        long id = rest.postForObject("/api/reservations", Map.of("spaceId", space, "driverName", "Asha",
                "plate", "UP16AB1234", "minutes", 30), JsonNode.class).get("id").asLong();

        ResponseEntity<String> response =
                rest.postForEntity("/api/reservations/" + id + "/pay", Map.of("method", "BITCOIN"), String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
