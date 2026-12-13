package com.parkpulse.reservation;

import com.parkpulse.account.Caller;
import com.parkpulse.mail.ReceiptMailer;
import com.parkpulse.reservation.ReservationDtos.BookingSlot;
import com.parkpulse.reservation.ReservationDtos.CheckInRequest;
import com.parkpulse.reservation.ReservationDtos.CreateReservationRequest;
import com.parkpulse.reservation.ReservationDtos.PayRequest;
import com.parkpulse.reservation.ReservationDtos.Quote;
import com.parkpulse.reservation.ReservationDtos.Receipt;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Instant;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.net.URI;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reservations")
@Tag(name = "Reservations", description = "Hold a free space now, or book a time slot up to 7 days ahead")
public class ReservationController {

    private final ReservationService reservationService;
    private final ReceiptMailer receiptMailer;

    public ReservationController(ReservationService reservationService, ReceiptMailer receiptMailer) {
        this.reservationService = reservationService;
        this.receiptMailer = receiptMailer;
    }

    @PostMapping
    @Operation(summary = "Reserve a FREE space now, or book a later time slot",
            description = "Works as a guest; with a token the reservation is also linked to the account.")
    @ApiResponse(responseCode = "201", description = "Reserved")
    @ApiResponse(responseCode = "400", description = "Invalid body; `errors` lists each field")
    @ApiResponse(responseCode = "404", description = "Unknown space")
    @ApiResponse(responseCode = "409",
            description = "The space is not free now, its slot overlaps another booking, or someone was first")
    public ResponseEntity<ReservationResponse> reserve(
            @Valid @RequestBody CreateReservationRequest request, @AuthenticationPrincipal Jwt jwt) {
        ReservationResponse created = reservationService.reserve(request, Caller.from(jwt));
        return ResponseEntity.created(URI.create("/api/reservations/" + created.id())).body(created);
    }

    @GetMapping
    @Operation(summary = "Reservations for a number plate, newest first")
    public List<ReservationResponse> byPlate(
            @RequestParam @NotBlank @Pattern(regexp = ReservationDtos.PLATE_PATTERN) String plate) {
        return reservationService.findByPlate(plate);
    }

    @GetMapping("/check-in/{code}")
    @Operation(summary = "The reservation behind a QR pass's check-in code")
    @ApiResponse(responseCode = "404", description = "No reservation has this code")
    public ReservationResponse byCheckInCode(@PathVariable String code) {
        return reservationService.findByCheckInCode(code);
    }

    @PostMapping("/check-in")
    @Operation(summary = "Check in with a QR pass: the car has arrived and the space becomes OCCUPIED")
    @ApiResponse(responseCode = "404", description = "No reservation has this code")
    @ApiResponse(responseCode = "409", description = "Too early, already used, cancelled or expired")
    public ReservationResponse checkIn(@Valid @RequestBody CheckInRequest request) {
        return reservationService.checkIn(request.code());
    }

    @GetMapping("/quote")
    @Operation(summary = "What a booking of a space would cost, GST and demand pricing included",
            description = "Pass startsAt for a later slot: its price follows the occupancy forecast for that hour.")
    public Quote quote(@RequestParam Long spaceId, @RequestParam int minutes,
            @RequestParam(required = false) Instant startsAt, @RequestParam(required = false) String plate) {
        return reservationService.quote(spaceId, minutes, startsAt, plate);
    }

    @PostMapping("/{id}/pay")
    @Operation(summary = "Pay for a reservation (simulated checkout: no money moves)",
            description = "Always succeeds and issues a receipt. No card or account details are taken.")
    @ApiResponse(responseCode = "403", description = "Made by a signed-in user other than the caller")
    @ApiResponse(responseCode = "409", description = "Already paid, or cancelled / expired")
    public ReservationResponse pay(@PathVariable Long id, @Valid @RequestBody PayRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        Caller caller = Caller.from(jwt);
        ReservationResponse paid = reservationService.pay(id, request.method(), caller);
        receiptMailer.bookingPaid(id, caller); // after the payment has committed
        return paid;
    }

    @GetMapping("/{id}/receipt")
    @Operation(summary = "The GST receipt of a paid reservation")
    @ApiResponse(responseCode = "404", description = "Unknown, or not paid yet")
    public Receipt receipt(@PathVariable Long id, @AuthenticationPrincipal Jwt jwt) {
        return reservationService.receipt(id, Caller.from(jwt));
    }

    @GetMapping("/space/{spaceId}/slots")
    @Operation(summary = "A space's booked time slots from now on, soonest first (no driver details)")
    @ApiResponse(responseCode = "404", description = "Unknown space")
    public List<BookingSlot> slots(@PathVariable Long spaceId) {
        return reservationService.upcomingSlots(spaceId);
    }

    @GetMapping("/mine")
    @Operation(summary = "The signed-in user's reservations, newest first",
            security = @SecurityRequirement(name = "bearer"))
    @ApiResponse(responseCode = "401", description = "No valid token")
    public List<ReservationResponse> mine(@AuthenticationPrincipal Jwt jwt) {
        return reservationService.findMine(Caller.from(jwt).userId());
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Cancel an ACTIVE reservation and free its space")
    @ApiResponse(responseCode = "204", description = "Cancelled")
    @ApiResponse(responseCode = "403", description = "Made by a signed-in user other than the caller")
    @ApiResponse(responseCode = "409", description = "Already expired, cancelled or fulfilled")
    public ResponseEntity<Void> cancel(@PathVariable Long id, @AuthenticationPrincipal Jwt jwt) {
        reservationService.cancel(id, Caller.from(jwt));
        return ResponseEntity.noContent().build();
    }
}
