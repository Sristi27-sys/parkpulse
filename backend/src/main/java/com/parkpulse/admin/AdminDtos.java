package com.parkpulse.admin;

import com.parkpulse.billing.DemandPricing;

import com.parkpulse.garage.SpaceType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;

public final class AdminDtos {

    private AdminDtos() {
    }

    @Schema(description = "A new hourly rate in paise, GST included (₹1 to ₹1,000 an hour)")
    public record RateUpdate(
            @NotNull SpaceType spaceType,
            @Min(value = 100, message = "must be at least ₹1") @Max(value = 100_000,
                    message = "must be at most ₹1,000") int paisePerHour) {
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

    @Schema(description = "A garage's takings for one month, day by day (garage local time)")
    public record MonthTakings(
            Long garageId,
            @Schema(description = "The month, e.g. 2026-12") String month,
            @Schema(description = "Checkouts completed in the month") long paid,
            @Schema(description = "Takings in paise, GST included, refunds excluded") long revenuePaise,
            @Schema(description = "Every day of the month, days without takings included") List<DayTakings> days,
            @Schema(description = "Monthly passes sold in the month") long passesSold,
            @Schema(description = "Takings from monthly passes, paise, GST included") long passRevenuePaise) {
    }

    @Schema(description = "One day's checkouts and takings")
    public record DayTakings(LocalDate date, long paid, long revenuePaise) {
    }

    @Schema(description = "A garage's demand pricing, and what it does at the current occupancy")
    public record DemandPricingStatus(DemandPricing rule, double occupancyNow, DemandPricing.Adjustment now) {
    }
}
