package com.parkpulse.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.fasterxml.jackson.databind.JsonNode;
import com.parkpulse.support.PostgresIntegrationTest;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** With a mail server configured, a signed-in driver gets each receipt by email; a guest does not. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.mail.from=ParkPulse <receipts@parkpulse.test>",
        "app.security.jwt-secret=an-integration-test-secret-of-32+bytes"})
class ReceiptMailIT extends PostgresIntegrationTest {

    @MockitoBean
    private JavaMailSender mail;

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private String driver;

    @BeforeEach
    void signUp() {
        resetBookings(jdbc);
        driver = rest.postForEntity("/api/auth/register",
                Map.of("email", "mail-me@example.com", "password", "correct horse", "displayName", "Meera"),
                JsonNode.class).getBody().get("token").asText();
    }

    @AfterEach
    void cleanUp() {
        resetBookings(jdbc);
        jdbc.update("delete from monthly_pass");
        jdbc.update("delete from app_user where email = 'mail-me@example.com'");
    }

    @Test
    void aSignedInDriverIsEmailedTheReceipt() {
        long id = book(driver).get("id").asLong();
        assertThat(pay(id, driver).getStatusCode()).isEqualTo(HttpStatus.OK);

        SimpleMailMessage sent = sentMessage();
        String receiptNumber = rest.exchange("/api/reservations/" + id + "/receipt", HttpMethod.GET,
                withToken(driver, null), JsonNode.class).getBody().get("receiptNumber").asText();
        assertThat(sent.getTo()).containsExactly("mail-me@example.com");
        assertThat(sent.getFrom()).isEqualTo("ParkPulse <receipts@parkpulse.test>");
        assertThat(sent.getSubject()).isEqualTo("ParkPulse receipt " + receiptNumber);
        assertThat(sent.getText()).startsWith("Hi Meera,").contains("DL3CMA1234").contains("by UPI")
                .contains("no money moved");
    }

    @Test
    void aGuestHasNoAddressSoNothingIsSent() {
        long id = book(null).get("id").asLong();
        assertThat(pay(id, null).getStatusCode()).isEqualTo(HttpStatus.OK);

        verify(mail, after(500).never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void aMonthlyPassIsEmailedToo() {
        String month = YearMonth.now(ZoneId.of("Asia/Kolkata")).toString();
        ResponseEntity<JsonNode> bought = rest.exchange("/api/passes", HttpMethod.POST, withToken(driver,
                Map.of("garageId", 1, "plate", "DL3C MA 1234", "month", month, "method", "CARD")), JsonNode.class);
        assertThat(bought.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        SimpleMailMessage sent = sentMessage();
        assertThat(sent.getSubject()).isEqualTo("ParkPulse monthly pass " + bought.getBody().get("passNumber").asText());
        assertThat(sent.getText()).contains("Month          " + month).contains("by card");
    }

    private SimpleMailMessage sentMessage() {
        ArgumentCaptor<SimpleMailMessage> message = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(5000)).send(message.capture());
        return message.getValue();
    }

    private JsonNode book(String token) {
        long space = jdbc.queryForObject("""
                select s.id from space s join level l on l.id = s.level_id
                where l.garage_id = 1 and s.status = 'FREE' and s.type = 'STANDARD' order by s.id limit 1""",
                Long.class);
        Map<String, Object> body = Map.of("spaceId", space, "driverName", "Meera", "plate", "DL3C MA 1234",
                "minutes", 30);
        ResponseEntity<JsonNode> response =
                rest.exchange("/api/reservations", HttpMethod.POST, withToken(token, body), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return response.getBody();
    }

    private ResponseEntity<String> pay(long id, String token) {
        return rest.exchange("/api/reservations/" + id + "/pay", HttpMethod.POST,
                withToken(token, Map.of("method", "UPI")), String.class);
    }

    private static <T> HttpEntity<T> withToken(String token, T body) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return new HttpEntity<>(body, headers);
    }
}
