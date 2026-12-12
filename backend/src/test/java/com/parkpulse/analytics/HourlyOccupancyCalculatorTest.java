package com.parkpulse.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.analytics.HourlyOccupancyCalculator.Change;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class HourlyOccupancyCalculatorTest {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final LocalDate DAY = LocalDate.of(2026, 12, 10);
    private static final Instant LONG_AFTER = Instant.parse("2027-01-01T00:00:00Z");

    @Test
    void withoutEventsOccupancyStaysAtTheStartOfDayLevel() {
        List<Double> hourly = HourlyOccupancyCalculator.hourly(DAY, IST, LONG_AFTER, 10, 4, List.of());

        assertThat(hourly).hasSize(24).containsOnly(40.0);
    }

    @Test
    void anHourIsTimeWeighted() {
        // 10 spaces, empty; 4 cars arrive at 09:30 IST and stay: 09:00-10:00 is 0 for 30 min, 4 for 30 min.
        List<Change> changes = List.of(
                arrive("09:30"), arrive("09:30"), arrive("09:30"), arrive("09:30"));

        List<Double> hourly = HourlyOccupancyCalculator.hourly(DAY, IST, LONG_AFTER, 10, 0, changes);

        assertThat(hourly.get(8)).isEqualTo(0.0);
        assertThat(hourly.get(9)).isEqualTo(20.0);
        assertThat(hourly.get(10)).isEqualTo(40.0);
    }

    @Test
    void departuresBringOccupancyDown() {
        // 2 spaces both occupied from midnight; one leaves at 12:15.
        List<Double> hourly = HourlyOccupancyCalculator.hourly(DAY, IST, LONG_AFTER, 2, 2, List.of(leave("12:15")));

        assertThat(hourly.get(11)).isEqualTo(100.0);
        assertThat(hourly.get(12)).isEqualTo(62.5);
        assertThat(hourly.get(13)).isEqualTo(50.0);
    }

    @Test
    void eventsAreSortedBeforeReplay() {
        List<Change> outOfOrder = List.of(leave("10:30"), arrive("10:00"));

        List<Double> hourly = HourlyOccupancyCalculator.hourly(DAY, IST, LONG_AFTER, 1, 0, outOfOrder);

        assertThat(hourly.get(10)).isEqualTo(50.0);
        assertThat(hourly.get(11)).isEqualTo(0.0);
    }

    @Test
    void hoursAfterNowAreNullAndTheCurrentHourIsAveragedUpToNow() {
        Instant now = at("14:30");
        List<Double> hourly = HourlyOccupancyCalculator.hourly(DAY, IST, now, 4, 0, List.of(arrive("14:15")));

        assertThat(hourly.get(13)).isEqualTo(0.0);
        // 14:00-14:30: 0 cars for 15 min, 1 of 4 for 15 min -> 12.5%
        assertThat(hourly.get(14)).isEqualTo(12.5);
        assertThat(hourly.subList(15, 24)).containsOnlyNulls();
    }

    @Test
    void aFutureDayIsAllNulls() {
        List<Double> hourly = HourlyOccupancyCalculator.hourly(DAY, IST, at("00:00").minusSeconds(1), 4, 0, List.of());

        assertThat(hourly).containsOnlyNulls();
    }

    @Test
    void occupancyNeverGoesBelowZeroOrAboveFull() {
        List<Change> tooManyLeaves = List.of(leave("01:00"), leave("01:00"));
        List<Change> tooManyArrivals = List.of(arrive("01:00"), arrive("01:00"), arrive("01:00"));

        assertThat(HourlyOccupancyCalculator.hourly(DAY, IST, LONG_AFTER, 2, 0, tooManyLeaves).get(1)).isEqualTo(0.0);
        assertThat(HourlyOccupancyCalculator.hourly(DAY, IST, LONG_AFTER, 2, 0, tooManyArrivals).get(1)).isEqualTo(100.0);
    }

    @Test
    void peakHourIsTheHighestValueAndIgnoresNulls() {
        assertThat(HourlyOccupancyCalculator.peakHour(Arrays.asList(10.0, 80.0, 40.0, null))).isEqualTo(1);
        assertThat(HourlyOccupancyCalculator.peakHour(Arrays.asList(50.0, 50.0))).isZero();
        assertThat(HourlyOccupancyCalculator.peakHour(Arrays.asList(null, null))).isEqualTo(-1);
    }

    private static Change arrive(String time) {
        return new Change(at(time), 1);
    }

    private static Change leave(String time) {
        return new Change(at(time), -1);
    }

    private static Instant at(String localTime) {
        return DAY.atTime(java.time.LocalTime.parse(localTime)).atZone(IST).toInstant();
    }
}
