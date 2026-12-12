package com.parkpulse.analytics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.parkpulse.analytics.HourlyOccupancyResponse.HourPoint;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/** Replays the seeded week of history (migration V3) through the analytics service. */
@SpringBootTest
class AnalyticsIT extends PostgresIntegrationTest {

    @Autowired
    private AnalyticsService analytics;

    @Test
    void yesterdayHasAFullDayWithCommuterPeaks() {
        HourlyOccupancyResponse response = analytics.hourly(1L, analytics.today().minusDays(1));

        assertThat(response.levels()).hasSize(2);
        assertThat(response.timezone()).isEqualTo("Asia/Kolkata");
        assertThat(response.overall().hours()).hasSize(24)
                .extracting(HourPoint::occupancyPercent)
                .doesNotContainNull()
                .allSatisfy(p -> assertThat(p).isBetween(0.0, 100.0));

        HourPoint peak = response.overall().peak();
        assertThat(peak.hour()).isBetween(8, 21);
        assertThat(peak.occupancyPercent()).isGreaterThan(50.0);
        // Night is quieter than the peak.
        assertThat(response.overall().hours().get(3).occupancyPercent()).isLessThan(peak.occupancyPercent());
    }

    @Test
    void tomorrowHasNoDataYet() {
        HourlyOccupancyResponse response = analytics.hourly(1L, analytics.today().plusDays(1));

        assertThat(response.overall().hours()).extracting(HourPoint::occupancyPercent).containsOnlyNulls();
        assertThat(response.overall().peak()).isNull();
    }

    @Test
    void unknownGarageIsNotFound() {
        assertThatThrownBy(() -> analytics.hourly(404L, analytics.today()))
                .isInstanceOf(NotFoundException.class);
    }
}
