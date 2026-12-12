package com.parkpulse.simulator;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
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

    public SimulatorController(SimulatorService simulator) {
        this.simulator = simulator;
    }

    @GetMapping
    @Operation(summary = "Current simulator settings")
    public SimulatorSettings get() {
        return simulator.settings();
    }

    @PutMapping
    @Operation(summary = "Pause/resume the simulator or change its speed (0.2-20 events/sec)")
    public SimulatorSettings update(@Valid @RequestBody SimulatorSettings settings) {
        return simulator.update(settings);
    }
}
