package com.parkpulse.admin;

import com.parkpulse.garage.SpaceType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public final class AdminDtos {

    private AdminDtos() {
    }

    @Schema(description = "A new hourly rate in paise, GST included (Rs 1 to Rs 1,000 an hour)")
    public record RateUpdate(
            @NotNull SpaceType spaceType,
            @Min(value = 100, message = "must be at least Rs 1") @Max(value = 100_000,
                    message = "must be at most Rs 1,000") int paisePerHour) {
    }

    @Schema(description = "A garage's bookings and takings today (garage local time)")
    public record GarageStats(
            Long garageId,
            @Schema(description = "Bookings whose slot starts today") long bookingsToday,
            @Schema(description = "Spaces held right now for a car on its way") long activeHolds,
            @Schema(description = "Bookings for a later slot, not held yet") long scheduled,
            @Schema(description = "Checkouts completed today") long paidToday,
            @Schema(description = "Takings today in paise, GST included, refunds excluded") long revenuePaiseToday) {
    }
}
