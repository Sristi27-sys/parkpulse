package com.parkpulse.push;

import com.parkpulse.account.Caller;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/push")
@Tag(name = "Push alerts", description = "Web Push: booking alerts on a phone or desktop, even with ParkPulse closed")
public class PushController {

    /** The browser's {@code PushSubscription.toJSON()}. */
    public record SubscribeRequest(@NotBlank @Size(max = 1000) String endpoint, @NotNull @Valid Keys keys) {
    }

    public record Keys(@NotBlank @Size(max = 100) String p256dh, @NotBlank @Size(max = 40) String auth) {
    }

    public record PublicKeyResponse(String publicKey) {
    }

    private final PushService push;

    public PushController(PushService push) {
        this.push = push;
    }

    @GetMapping("/public-key")
    @Operation(summary = "The server's VAPID public key, for PushManager.subscribe")
    public PublicKeyResponse publicKey() {
        return new PublicKeyResponse(push.publicKey());
    }

    @PostMapping("/subscriptions")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Turn push alerts on for this browser; a first alert confirms it works")
    public ResponseEntity<Void> subscribe(@Valid @RequestBody SubscribeRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        push.subscribe(Caller.from(jwt).userId(), request.endpoint(), request.keys().p256dh(), request.keys().auth());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/subscriptions")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Turn push alerts off for this browser")
    public ResponseEntity<Void> unsubscribe(@RequestParam String endpoint, @AuthenticationPrincipal Jwt jwt) {
        push.unsubscribe(Caller.from(jwt).userId(), endpoint);
        return ResponseEntity.noContent().build();
    }
}
