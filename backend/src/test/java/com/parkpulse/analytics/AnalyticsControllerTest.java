package com.parkpulse.analytics;

import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parkpulse.analytics.HourlyOccupancyResponse.HourPoint;
import com.parkpulse.analytics.HourlyOccupancyResponse.Series;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import com.parkpulse.security.SecurityConfig;

@Import(SecurityConfig.class)
@WebMvcTest(AnalyticsController.class)
class AnalyticsControllerTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 12);

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private AnalyticsService analytics;

    @Test
    void defaultsToTodayInTheGarageTimeZone() throws Exception {
        when(analytics.today()).thenReturn(TODAY);
        when(analytics.hourly(1L, TODAY)).thenReturn(response(TODAY));

        mvc.perform(get("/api/garages/1/analytics/hourly"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2026-12-12"))
                .andExpect(jsonPath("$.overall.peak.hour").value(18))
                .andExpect(jsonPath("$.overall.hours[1].occupancyPercent").value(nullValue()));
    }

    @Test
    void acceptsAnIsoDate() throws Exception {
        LocalDate day = LocalDate.of(2026, 12, 5);
        when(analytics.hourly(1L, day)).thenReturn(response(day));

        mvc.perform(get("/api/garages/1/analytics/hourly").param("date", "2026-12-05"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2026-12-05"));
    }

    @Test
    void rejectsAnInvalidDate() throws Exception {
        mvc.perform(get("/api/garages/1/analytics/hourly").param("date", "12/05/2026"))
                .andExpect(status().isBadRequest());
    }

    private static HourlyOccupancyResponse response(LocalDate date) {
        HourPoint peak = new HourPoint(18, 91.5);
        Series overall = new Series(null, "All levels", List.of(new HourPoint(0, 12.0), new HourPoint(1, null)), peak);
        return new HourlyOccupancyResponse(1L, date, "Asia/Kolkata", overall, List.of());
    }
}
