package com.parkpulse.reservation;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parkpulse.account.Caller;
import com.parkpulse.billing.PaymentStatus;
import com.parkpulse.mail.ReceiptMailer;
import com.parkpulse.account.TokenService;
import com.parkpulse.common.ConflictException;
import com.parkpulse.common.ForbiddenException;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import com.parkpulse.security.SecurityConfig;

@Import(SecurityConfig.class)
@WebMvcTest(ReservationController.class)
class ReservationControllerTest {

    private static final Instant NOW = Instant.parse("2026-12-12T09:30:00Z");

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private ReceiptMailer receiptMailer;

    @MockitoBean
    private ReservationService service;

    @Test
    void createsAReservation() throws Exception {
        when(service.reserve(any(), any())).thenReturn(response(ReservationStatus.ACTIVE));

        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spaceId": 7, "driverName": "Asha", "plate": "UP16 AB 1234", "minutes": 30}"""))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/reservations/100"))
                .andExpect(jsonPath("$.spaceCode").value("L1-A07"))
                .andExpect(jsonPath("$.expiresAt").value("2026-12-12T10:00:00Z"));
    }

    @Test
    void invalidFieldsAreA400WithFieldDetails() throws Exception {
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spaceId": 7, "driverName": " ", "plate": "!!", "minutes": 10}"""))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.title").value("Validation failed"))
                .andExpect(jsonPath("$.errors[*].field", containsInAnyOrder("driverName", "plate", "minutes")));
        verifyNoInteractions(service);
    }

    @Test
    void minutesAbove120AreRejected() throws Exception {
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spaceId": 7, "driverName": "Asha", "plate": "UP16AB1234", "minutes": 121}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("minutes"));
    }

    @Test
    void malformedJsonIsA400() throws Exception {
        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON).content("{not json"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aSpaceThatIsNotFreeIsA409() throws Exception {
        when(service.reserve(any(), any())).thenThrow(new ConflictException("Space L1-A07 is OCCUPIED, not FREE"));

        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spaceId": 7, "driverName": "Asha", "plate": "UP16AB1234", "minutes": 30}"""))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("Space L1-A07 is OCCUPIED, not FREE"));
    }

    @Test
    void losingTheOptimisticLockRaceIsA409() throws Exception {
        when(service.reserve(any(), any())).thenThrow(new ObjectOptimisticLockingFailureException("Space", 7L));

        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spaceId": 7, "driverName": "Asha", "plate": "UP16AB1234", "minutes": 30}"""))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Conflict"));
    }

    @Test
    void findsReservationsByPlate() throws Exception {
        when(service.findByPlate("up16ab1234")).thenReturn(List.of(response(ReservationStatus.ACTIVE)));

        mvc.perform(get("/api/reservations").param("plate", "up16ab1234"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].plate").value("UP16AB1234"));
    }

    @Test
    void plateIsRequiredForLookup() throws Exception {
        mvc.perform(get("/api/reservations")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/reservations").param("plate", "<script>"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("plate"));
    }

    @Test
    void cancelsAReservation() throws Exception {
        mvc.perform(delete("/api/reservations/100")).andExpect(status().isNoContent());
    }

    @Test
    void cancellingAFinishedReservationIsA409() throws Exception {
        doThrow(new ConflictException("Reservation 100 is already EXPIRED")).when(service).cancel(eq(100L), any());

        mvc.perform(delete("/api/reservations/100"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Reservation 100 is already EXPIRED"));
    }

    @Test
    void aGuestReservationIsNotLinkedToAnAccount() throws Exception {
        when(service.reserve(any(), any())).thenReturn(response(ReservationStatus.ACTIVE));

        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isCreated());
        verify(service).reserve(any(), isNull());
    }

    @Test
    void aSignedInReservationCarriesTheCaller() throws Exception {
        when(service.reserve(any(), any())).thenReturn(response(ReservationStatus.ACTIVE));

        mvc.perform(post("/api/reservations").with(user(42, "USER"))
                        .contentType(MediaType.APPLICATION_JSON).content(BODY))
                .andExpect(status().isCreated());
        verify(service).reserve(any(), eq(new Caller(42L, "Asha", false)));
    }

    @Test
    void myReservationsNeedASignIn() throws Exception {
        mvc.perform(get("/api/reservations/mine"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Unauthorized"));
    }

    @Test
    void listsMyReservations() throws Exception {
        when(service.findMine(42L)).thenReturn(List.of(response(ReservationStatus.ACTIVE)));

        mvc.perform(get("/api/reservations/mine").with(user(42, "USER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].spaceCode").value("L1-A07"));
    }

    @Test
    void cancellingSomeoneElsesReservationIsA403() throws Exception {
        doThrow(new ForbiddenException("Only the account that made reservation 100 can cancel it."))
                .when(service).cancel(eq(100L), any());

        mvc.perform(delete("/api/reservations/100").with(user(7, "USER")))
                .andExpect(status().isForbidden());
    }

    @Test
    void anInvalidTokenIsRejectedEvenOnAPublicEndpoint() throws Exception {
        mvc.perform(get("/api/reservations").param("plate", "UP16AB1234")
                        .header("Authorization", "Bearer not-a-jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Your sign-in has expired or is invalid. Sign in again."));
    }

    private static final String BODY = """
            {"spaceId": 7, "driverName": "Asha", "plate": "UP16 AB 1234", "minutes": 30}""";

    static JwtRequestPostProcessor user(long id, String role) {
        return jwt().jwt(j -> j.subject(Long.toString(id)).claim("name", "Asha")
                        .claim(TokenService.ROLES_CLAIM, List.of(role)))
                .authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }

    private static ReservationResponse response(ReservationStatus status) {
        return new ReservationResponse(100L, 7L, "L1-A07", 1L, "Asha", "UP16AB1234",
                NOW, NOW.plusSeconds(1800), status, null, 2000, PaymentStatus.UNPAID, null, "ABCD2345");
    }
}
