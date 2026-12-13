package com.parkpulse.analytics;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import org.springframework.lang.Nullable;

@Schema(description = "Average occupancy by day of the week and hour, over the past weeks")
public record BusyHoursResponse(
        Long garageId,
        String timezone,
        int weeks,
        @Schema(description = "Past days with sensor data that the averages come from") int basedOnDays,
        @Schema(description = "7 × 24 cells, Monday 00:00 first") List<Cell> cells) {

    /** {@code dayOfWeek} is 1 (Monday) to 7 (Sunday); {@code percent} is null with no data. */
    public record Cell(int dayOfWeek, int hour, @Nullable Double percent) {
    }
}
