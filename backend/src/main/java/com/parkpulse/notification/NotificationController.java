package com.parkpulse.notification;

import com.parkpulse.account.Caller;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notifications")
@Tag(name = "Notifications", description = "The signed-in user's alerts; new ones also arrive on STOMP /user/queue/notifications")
@SecurityRequirement(name = "bearer")
public class NotificationController {

    private final NotificationService notifications;

    public NotificationController(NotificationService notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    @Operation(summary = "The latest 30 notifications, newest first")
    public List<NotificationResponse> latest(@AuthenticationPrincipal Jwt jwt) {
        return notifications.latest(Caller.from(jwt).userId());
    }

    @PostMapping("/read")
    @Operation(summary = "Mark every notification read")
    public ResponseEntity<Void> markAllRead(@AuthenticationPrincipal Jwt jwt) {
        notifications.markAllRead(Caller.from(jwt).userId());
        return ResponseEntity.noContent().build();
    }
}
