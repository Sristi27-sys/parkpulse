package com.parkpulse.pass;

import com.parkpulse.account.Caller;
import com.parkpulse.billing.PaymentMethod;
import com.parkpulse.mail.ReceiptMailer;
import com.parkpulse.pass.PassService.PassPrice;
import com.parkpulse.reservation.ReservationDtos;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Monthly passes", description = "Buy a month of free bookings for one car at one garage")
public class PassController {

    public record BuyPassRequest(
            @NotNull Long garageId,
            @NotBlank @Pattern(regexp = ReservationDtos.PLATE_PATTERN,
                    message = "must be 4-16 letters, digits, spaces or hyphens") String plate,
            @NotBlank @Schema(description = "This month or next, garage time", example = "2026-12") String month,
            @NotNull PaymentMethod method) {
    }

    public record PassPriceUpdate(@Schema(description = "Paise, GST included") int pricePaise) {
    }

    private final PassService passes;
    private final ReceiptMailer receiptMailer;

    public PassController(PassService passes, ReceiptMailer receiptMailer) {
        this.passes = passes;
        this.receiptMailer = receiptMailer;
    }

    @GetMapping("/api/garages/{id}/pass-price")
    @Operation(summary = "The price of a monthly pass at a garage (paise, GST included)")
    public PassPrice price(@PathVariable Long id) {
        return passes.price(id);
    }

    @GetMapping("/api/passes/mine")
    @Operation(summary = "The signed-in user's monthly passes, newest month first")
    @SecurityRequirement(name = "bearer")
    public List<MonthlyPass> mine(@AuthenticationPrincipal Jwt jwt) {
        return passes.mine(Caller.from(jwt).userId());
    }

    @PostMapping("/api/passes")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Buy a monthly pass (simulated checkout: no money moves)")
    @SecurityRequirement(name = "bearer")
    public MonthlyPass buy(@Valid @RequestBody BuyPassRequest request, @AuthenticationPrincipal Jwt jwt) {
        long userId = Caller.from(jwt).userId();
        MonthlyPass pass = passes.buy(userId, request.garageId(), request.plate(), request.month(), request.method());
        receiptMailer.passBought(pass, userId); // after the purchase has committed
        return pass;
    }

    @PutMapping("/api/admin/garages/{id}/pass-price")
    @Operation(summary = "Admin: set the monthly pass price; applies to passes bought from now on")
    @SecurityRequirement(name = "bearer")
    public PassPrice setPrice(@PathVariable Long id, @RequestBody PassPriceUpdate update,
            @AuthenticationPrincipal Jwt jwt) {
        return passes.setPrice(id, update.pricePaise(), Caller.from(jwt));
    }
}
