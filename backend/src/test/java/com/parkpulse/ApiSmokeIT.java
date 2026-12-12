package com.parkpulse;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

/** Boots the whole application against PostgreSQL and checks the public entry points. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiSmokeIT extends PostgresIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Test
    void healthEndpointIsUp() {
        String body = rest.getForObject("/api/actuator/health", String.class);
        assertThat(body).contains("\"status\":\"UP\"");
    }

    @Test
    void openApiDocumentListsTheGarageEndpoints() {
        ResponseEntity<String> docs = rest.getForEntity("/api/v3/api-docs", String.class);
        assertThat(docs.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(docs.getBody()).contains("/api/garages/{id}/summary", "/api/levels/{id}/spaces");
    }

    @Test
    void swaggerUiIsServed() {
        ResponseEntity<String> ui = rest.getForEntity("/api/swagger-ui/index.html", String.class);
        assertThat(ui.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void seededGarageIsReturnedWithSummary() {
        assertThat(rest.getForObject("/api/garages", String.class)).contains("Central Plaza", "Noida");
        assertThat(rest.getForObject("/api/garages/1/summary", String.class)).contains("\"total\":120");
    }

    @Test
    void corsPreflightAllowsTheConfiguredFrontendOrigin() {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://localhost:5173");
        headers.setAccessControlRequestMethod(HttpMethod.GET);
        ResponseEntity<String> response = rest.exchange(
                "/api/garages", HttpMethod.OPTIONS, new HttpEntity<>(headers), String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getAccessControlAllowOrigin()).isEqualTo("http://localhost:5173");
    }

    /** The frontend's demo-mode switch fetches health from the browser, so it needs CORS too. */
    @Test
    void healthEndpointAllowsTheFrontendOrigin() {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://localhost:5173");
        ResponseEntity<String> response = rest.exchange(
                "/api/actuator/health", HttpMethod.GET, new HttpEntity<>(headers), String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getAccessControlAllowOrigin()).isEqualTo("http://localhost:5173");
    }

    @Test
    void corsPreflightRejectsAnUnknownOrigin() {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("https://evil.example");
        headers.setAccessControlRequestMethod(HttpMethod.GET);
        ResponseEntity<String> response = rest.exchange(
                "/api/garages", HttpMethod.OPTIONS, new HttpEntity<>(headers), String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }
}
