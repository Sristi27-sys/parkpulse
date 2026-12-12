package com.parkpulse.analytics;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;

@Schema(description = "Expected occupancy for the coming hours, from the last week's pattern and today's deviation")
public record ForecastResponse(
        Long garageId,
        String timezone,
        Instant generatedAt,
        @Schema(description = "Share of spaces with a car in them right now") double currentPercent,
        @Schema(description = "How many past days the pattern comes from (0: no history yet)") int basedOnDays,
        List<ForecastHour> hours) {

    public record ForecastHour(Instant startsAt, int hour, double percent, double low, double high) {
    }
}
