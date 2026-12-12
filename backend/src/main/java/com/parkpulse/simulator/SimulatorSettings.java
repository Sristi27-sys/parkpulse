package com.parkpulse.simulator;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

public record SimulatorSettings(
        @NotNull Boolean enabled,
        @NotNull
        @DecimalMin("0.2")
        @DecimalMax("20.0")
        @Schema(description = "Sensor events generated per second", example = "2")
        Double eventsPerSecond) {
}
