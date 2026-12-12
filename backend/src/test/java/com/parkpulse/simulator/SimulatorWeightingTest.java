package com.parkpulse.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class SimulatorWeightingTest {

    @ParameterizedTest
    @ValueSource(ints = {9, 10, 11, 17, 18, 19, 20})
    void rushHoursAreBusierThanAnyOffPeakHour(int rushHour) {
        double rush = SimulatorWeighting.targetOccupancy(rushHour);
        IntStream.of(0, 1, 2, 3, 4, 5, 6, 13, 14, 22, 23)
                .forEach(offPeak -> assertThat(rush).isGreaterThan(SimulatorWeighting.targetOccupancy(offPeak)));
    }

    @Test
    void everyHourHasATargetBetweenZeroAndOne() {
        IntStream.range(0, 24).forEach(hour ->
                assertThat(SimulatorWeighting.targetOccupancy(hour)).isBetween(0.0, 1.0));
    }

    @Test
    void hoursOutsideTheDayAreRejected() {
        assertThatThrownBy(() -> SimulatorWeighting.targetOccupancy(24)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SimulatorWeighting.targetOccupancy(-1)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void arrivalsAndDeparturesAreEvenAtTarget() {
        assertThat(SimulatorWeighting.arrivalProbability(0.6, 0.6)).isEqualTo(0.5);
    }

    @Test
    void belowTargetArrivalsAreLikelierAndAboveTargetDeparturesAre() {
        assertThat(SimulatorWeighting.arrivalProbability(0.4, 0.6)).isGreaterThan(0.5);
        assertThat(SimulatorWeighting.arrivalProbability(0.8, 0.6)).isLessThan(0.5);
        assertThat(SimulatorWeighting.arrivalProbability(0.3, 0.6))
                .isGreaterThan(SimulatorWeighting.arrivalProbability(0.5, 0.6));
    }

    @Test
    void probabilityNeverReachesZeroOrOne() {
        assertThat(SimulatorWeighting.arrivalProbability(0.0, 1.0)).isEqualTo(0.95);
        assertThat(SimulatorWeighting.arrivalProbability(1.0, 0.0)).isEqualTo(0.05);
    }
}
