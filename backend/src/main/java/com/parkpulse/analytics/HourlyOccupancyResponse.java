package com.parkpulse.analytics;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

@Schema(description = "Occupancy % for each local hour of one day, per level and for the whole garage")
public record HourlyOccupancyResponse(
        Long garageId,
        LocalDate date,
        String timezone,
        Series overall,
        List<Series> levels) {

    /** {@code levelId} is null for the whole-garage series. */
    public record Series(Long levelId, String name, List<HourPoint> hours, HourPoint peak) {
    }

    /** {@code occupancyPercent} is null for hours that have not happened yet. */
    public record HourPoint(int hour, Double occupancyPercent) {
    }
}
