package com.parkpulse.reservation;

import com.parkpulse.billing.DemandPricing;

import com.parkpulse.billing.PaymentMethod;
import com.parkpulse.billing.PaymentStatus;
import com.parkpulse.garage.SpaceType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Locale;
import org.springframework.lang.Nullable;

public final class ReservationDtos {

    private ReservationDtos() {
    }

    public record CreateReservationRequest(
            @NotNull Long spaceId,
            @NotBlank @Size(max = 80) String driverName,
            @NotBlank
            @Pattern(regexp = PLATE_PATTERN, message = "must be 4-16 letters, digits, spaces or hyphens")
            @Schema(example = "UP16 AB 1234")
            String plate,
            @NotNull @Min(15) @Max(120) @Schema(description = "How long to hold the space", example = "30")
            Integer minutes,
            @Nullable
            @Schema(description = "When the slot starts, up to 7 days ahead; omit (or a past time) for now",
                    example = "2026-12-13T08:30:00Z")
            Instant startsAt) {

        /** A reservation starting now. */
        public CreateReservationRequest(Long spaceId, String driverName, String plate, Integer minutes) {
            this(spaceId, driverName, plate, minutes, null);
        }
    }

    @Schema(description = "A booked time slot of a space, without the driver's details")
    public record BookingSlot(Instant startsAt, Instant expiresAt, ReservationStatus status) {
    }

    @Schema(description = "A reservation; startsAt / expiresAt drive the countdowns in the UI")
    public record ReservationResponse(
            Long id,
            Long spaceId,
            String spaceCode,
            Long levelId,
            String driverName,
            String plate,
            Instant startsAt,
            Instant expiresAt,
            ReservationStatus status,
            @Schema(description = "Set when the booking had to move because its space was taken")
            @Nullable String movedFromCode,
            @Schema(description = "Price in paise, GST included") int amountPaise,
            PaymentStatus paymentStatus,
            @Nullable String receiptNumber,
            @Schema(description = "Goes on the QR pass; whoever has it can check in") String checkInCode) {

        static ReservationResponse from(Reservation r) {
            return new ReservationResponse(r.getId(), r.getSpace().getId(), r.getSpace().getCode(),
                    r.getSpace().getLevelId(), r.getDriverName(), r.getPlate(), r.getStartsAt(),
                    r.getExpiresAt(), r.getStatus(), r.getMovedFromCode(), r.getAmountPaise(),
                    r.getPaymentStatus(), r.getReceiptNumber(), r.getCheckInCode());
        }
    }

    @Schema(description = "What a booking of this space would cost, demand pricing included")
    public record Quote(
            Long spaceId,
            SpaceType spaceType,
            int minutes,
            @Schema(description = "The hourly rate charged: the base rate after the demand change") int paisePerHour,
            int amountPaise,
            @Schema(description = "The garage's rate for this kind of space") int basePaisePerHour,
            DemandPricing.Tier demandTier,
            @Schema(description = "Change to the base rate in percent; negative is cheaper") int adjustmentPercent,
            @Schema(description = "Occupancy the price is based on: now, or as forecast for a later start")
            double demandPercent,
            @Nullable @Schema(description = "The monthly pass that makes this booking free, if the plate has one")
            String passNumber) {
    }

    public record CheckInRequest(@NotBlank @Size(max = 16) String code) {
    }

    public record PayRequest(@NotNull PaymentMethod method) {
    }

    @Schema(description = "A GST receipt for a paid (or refunded) reservation")
    public record Receipt(
            String receiptNumber,
            Long reservationId,
            Instant paidAt,
            PaymentMethod method,
            PaymentStatus paymentStatus,
            String garageName,
            String garageCity,
            String spaceCode,
            SpaceType spaceType,
            String driverName,
            String plate,
            Instant startsAt,
            Instant expiresAt,
            int minutes,
            int totalPaise,
            int gstPaise,
            int gstPercent) {
    }

    public static final String PLATE_PATTERN = "^[A-Za-z0-9 -]{4,16}$";

    /** "up16 ab-1234" and "UP16AB1234" are the same car: upper-case, no spaces or hyphens. */
    public static String normalisePlate(String plate) {
        return plate.replaceAll("[\\s-]", "").toUpperCase(Locale.ROOT);
    }
}
