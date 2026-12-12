package com.parkpulse.garage;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parkpulse.common.NotFoundException;
import com.parkpulse.garage.GarageDtos.GarageResponse;
import com.parkpulse.garage.GarageDtos.GarageSummaryResponse;
import com.parkpulse.garage.GarageDtos.LevelResponse;
import com.parkpulse.garage.GarageDtos.LevelSummary;
import com.parkpulse.garage.GarageDtos.SpaceResponse;
import com.parkpulse.garage.GarageDtos.StatusCounts;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import com.parkpulse.security.SecurityConfig;

@Import(SecurityConfig.class)
@WebMvcTest(GarageController.class)
class GarageControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private GarageService service;

    @MockitoBean
    private com.parkpulse.billing.RateRepository rates;

    @Test
    void listsGarages() throws Exception {
        when(service.listGarages()).thenReturn(List.of(new GarageResponse(1L, "Central Plaza", "Noida", "Sector 18, Noida", 28.5708, 77.3261)));

        mvc.perform(get("/api/garages"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Central Plaza"))
                .andExpect(jsonPath("$[0].city").value("Noida"));
    }

    @Test
    void listsLevelsWithMapDimensions() throws Exception {
        when(service.levelsOf(1L)).thenReturn(List.of(new LevelResponse(1L, 1L, "Level 1", 1, 1000, 640)));

        mvc.perform(get("/api/garages/1/levels"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].floorNumber").value(1))
                .andExpect(jsonPath("$[0].width").value(1000))
                .andExpect(jsonPath("$[0].height").value(640));
    }

    @Test
    void listsSpacesWithPositionAndStatus() throws Exception {
        Instant since = Instant.parse("2026-12-12T10:15:30Z");
        when(service.spacesOn(1L)).thenReturn(List.of(new SpaceResponse(
                5L, 1L, "L1-A05", 304, 40, 52, 90, SpaceStatus.OCCUPIED, SpaceType.STANDARD, since)));

        mvc.perform(get("/api/levels/1/spaces"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].code").value("L1-A05"))
                .andExpect(jsonPath("$[0].x").value(304))
                .andExpect(jsonPath("$[0].status").value("OCCUPIED"))
                .andExpect(jsonPath("$[0].statusChangedAt").value("2026-12-12T10:15:30Z"));
    }

    @Test
    void returnsSummaryWithTotals() throws Exception {
        StatusCounts counts = StatusCounts.of(30, 25, 5);
        when(service.summary(1L)).thenReturn(new GarageSummaryResponse(
                1L, List.of(new LevelSummary(1L, "Level 1", 1, counts)), counts));

        mvc.perform(get("/api/garages/1/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.levels[0].counts.reserved").value(5))
                .andExpect(jsonPath("$.totals.total").value(60));
    }

    @Test
    void unknownIdIsA404ProblemDetail() throws Exception {
        when(service.levelsOf(99L)).thenThrow(new NotFoundException("Garage", 99L));

        mvc.perform(get("/api/garages/99/levels"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.title").value("Not found"))
                .andExpect(jsonPath("$.detail").value("Garage 99 was not found"));
    }

    @Test
    void nonNumericIdIsA400ProblemDetail() throws Exception {
        mvc.perform(get("/api/garages/abc/levels"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400));
    }
}
