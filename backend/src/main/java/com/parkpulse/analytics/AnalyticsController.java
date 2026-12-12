package com.parkpulse.analytics;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/garages/{id}/analytics")
@Tag(name = "Analytics", description = "Occupancy history replayed from sensor events")
public class AnalyticsController {

    private final AnalyticsService analytics;

    public AnalyticsController(AnalyticsService analytics) {
        this.analytics = analytics;
    }

    @GetMapping("/hourly")
    @Operation(summary = "Occupancy % per local hour for a day, per level, with the peak hour")
    public HourlyOccupancyResponse hourly(
            @PathVariable Long id,
            @Parameter(description = "Day in the garage's time zone (ISO date); defaults to today")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return analytics.hourly(id, date != null ? date : analytics.today());
    }

    @GetMapping("/forecast")
    @Operation(summary = "Expected occupancy % for each of the coming hours, with a likely range")
    public ForecastResponse forecast(
            @PathVariable Long id,
            @Parameter(description = "Hours ahead, from the next full hour (1-24)")
            @RequestParam(defaultValue = "12") @Min(1) @Max(24) int hours) {
        return analytics.forecast(id, hours);
    }
}
