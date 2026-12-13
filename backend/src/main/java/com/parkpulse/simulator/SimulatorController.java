package com.parkpulse.simulator;

import com.parkpulse.account.Caller;
import com.parkpulse.admin.AdminActivityLog;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/simulator")
@Tag(name = "Simulator", description = "The built-in sensor simulator that drives the live map")
public class SimulatorController {

    private final SimulatorService simulator;
    private final AdminActivityLog activity;

    public SimulatorController(SimulatorService simulator, AdminActivityLog activity) {
        this.simulator = simulator;
        this.activity = activity;
    }

    @GetMapping
    @Operation(summary = "Current simulator settings")
    public SimulatorSettings get() {
        return simulator.settings();
    }

    @PutMapping
    @Operation(summary = "Pause/resume the simulator or change its speed (0.2-20 events/sec)")
    public SimulatorSettings update(@Valid @RequestBody SimulatorSettings settings, @AuthenticationPrincipal Jwt jwt) {
        SimulatorSettings before = simulator.settings();
        SimulatorSettings after = simulator.update(settings);
        String change = change(before, after);
        if (change != null) {
            activity.record(Caller.from(jwt), null, AdminActivityLog.Action.SIMULATOR, "Simulator: " + change);
        }
        return after;
    }

    /** "paused", "resumed at 2 events a second" or "2 → 5 events a second"; null if nothing changed. */
    static String change(SimulatorSettings before, SimulatorSettings after) {
        String speed = rate(after.eventsPerSecond()) + " events a second";
        if (before.enabled() && !after.enabled()) {
            return "paused";
        }
        if (!before.enabled() && after.enabled()) {
            return "resumed at " + speed;
        }
        if (after.enabled() && !before.eventsPerSecond().equals(after.eventsPerSecond())) {
            return rate(before.eventsPerSecond()) + " → " + speed;
        }
        return null;
    }

    private static String rate(double eventsPerSecond) {
        return BigDecimal.valueOf(eventsPerSecond).stripTrailingZeros().toPlainString();
    }
}
