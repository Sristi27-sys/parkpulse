package com.parkpulse.reservation;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parkpulse.common.ConflictException;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ReservationController.class)
class ReservationControllerTest {

    private static final Instant NOW = Instant.parse("2026-12-12T09:30:00Z");

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private ReservationService service;

    @Test
    void createsAReservation() throws Exception {
        when(service.reserve(any())).thenReturn(response(ReservationStatus.ACTIVE));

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
        when(service.reserve(any())).thenThrow(new ConflictException("Space L1-A07 is OCCUPIED, not FREE"));

        mvc.perform(post("/api/reservations").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spaceId": 7, "driverName": "Asha", "plate": "UP16AB1234", "minutes": 30}"""))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("Space L1-A07 is OCCUPIED, not FREE"));
    }

    @Test
    void losingTheOptimisticLockRaceIsA409() throws Exception {
        when(service.reserve(any())).thenThrow(new ObjectOptimisticLockingFailureException("Space", 7L));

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
        doThrow(new ConflictException("Reservation 100 is already EXPIRED")).when(service).cancel(100L);

        mvc.perform(delete("/api/reservations/100"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Reservation 100 is already EXPIRED"));
    }

    private static ReservationResponse response(ReservationStatus status) {
        return new ReservationResponse(100L, 7L, "L1-A07", 1L, "Asha", "UP16AB1234",
                NOW, NOW.plusSeconds(1800), status);
    }
}
