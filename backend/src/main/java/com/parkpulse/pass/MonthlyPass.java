package com.parkpulse.pass;

import com.parkpulse.billing.PaymentMethod;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

@Schema(description = "A monthly pass: one car's bookings at one garage in one calendar month are free")
public record MonthlyPass(
        long id,
        @Schema(example = "PASS-202612-000001") String passNumber,
        long garageId,
        String garageName,
        String plate,
        @Schema(description = "Calendar month, garage time", example = "2026-12") String month,
        int pricePaise,
        PaymentMethod paymentMethod,
        Instant paidAt) {
}
