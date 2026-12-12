package com.parkpulse.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class OccupancyForecasterTest {

    /** A day that is 20% full overnight and 80% full from 09:00 to 18:59. */
    private static List<Double> day(double busy) {
        List<Double> hours = new ArrayList<>();
        for (int h = 0; h < 24; h++) {
            hours.add(h >= 9 && h < 19 ? busy : 20.0);
        }
        return hours;
    }

    @Test
    void followsTheUsualPatternWithTheRangeOfPastDays() {
        List<OccupancyForecaster.Point> points =
                OccupancyForecaster.forecast(List.of(day(70), day(90)), 7, 20, 3);

        assertThat(points).extracting(OccupancyForecaster.Point::hour).containsExactly(8, 9, 10);
        assertThat(points.get(0).percent()).isEqualTo(20.0);
        assertThat(points.get(1).percent()).isEqualTo(80.0);
        assertThat(points.get(1).low()).isEqualTo(70.0);
        assertThat(points.get(1).high()).isEqualTo(90.0);
    }

    @Test
    void aBusierThanUsualDayStaysBusierForAWhile() {
        // 50% now against a usual 20%: +30, carried over at 0.7 per hour ahead.
        List<OccupancyForecaster.Point> points =
                OccupancyForecaster.forecast(List.of(day(80), day(80)), 7, 50, 3);

        assertThat(points.get(0).percent()).isEqualTo(41.0); // 20 + 30 * 0.7
        assertThat(points.get(1).percent()).isEqualTo(94.7); // 80 + 30 * 0.49
        assertThat(points.get(2).percent()).isEqualTo(90.3); // 80 + 30 * 0.343
    }

    @Test
    void staysWithinZeroAndAHundred() {
        List<OccupancyForecaster.Point> points =
                OccupancyForecaster.forecast(List.of(day(98)), 8, 100, 2);

        assertThat(points).allSatisfy(p -> {
            assertThat(p.percent()).isBetween(0.0, 100.0);
            assertThat(p.high()).isLessThanOrEqualTo(100.0);
        });
    }

    @Test
    void withoutHistoryExpectsThingsToStayAsTheyAre() {
        List<Double> unknown = new ArrayList<>(Collections.nCopies(24, (Double) null));
        List<OccupancyForecaster.Point> points = OccupancyForecaster.forecast(List.of(unknown), 23, 42.5, 2);

        assertThat(points).extracting(OccupancyForecaster.Point::hour).containsExactly(0, 1);
        assertThat(points).allSatisfy(p -> assertThat(p.percent()).isEqualTo(42.5));
    }
}
