package com.parkpulse.billing;

import com.parkpulse.analytics.AnalyticsService;
import com.parkpulse.billing.DemandPricing.Adjustment;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import java.time.Clock;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * How full a garage is (or is expected to be) when a booking starts, and the price change that
 * brings. "Now" counts occupied and reserved spaces; a later slot uses the occupancy forecast for
 * that hour.
 */
@Service
public class DemandPricingService {

    /** Demand at a moment: the occupancy it is based on and the resulting change to the rate. */
    public record Demand(double percent, Adjustment adjustment) {
    }

    private final DemandPricingRepository rules;
    private final SpaceRepository spaces;
    private final AnalyticsService analytics;
    private final Clock clock;
    private final boolean enabled;

    public DemandPricingService(DemandPricingRepository rules, SpaceRepository spaces, AnalyticsService analytics,
            Clock clock, @Value("${app.pricing.demand-enabled:true}") boolean enabled) {
        this.rules = rules;
        this.spaces = spaces;
        this.analytics = analytics;
        this.clock = clock;
        this.enabled = enabled;
    }

    public DemandPricing rule(Long garageId) {
        return rules.find(garageId).orElse(DemandPricing.DEFAULT);
    }

    public Demand demandAt(Long garageId, Instant startsAt) {
        Double expected = startsAt.isAfter(clock.instant()) ? analytics.expectedPercent(garageId, startsAt) : null;
        double percent = expected != null ? expected : takenNow(garageId);
        Adjustment adjustment = enabled ? rule(garageId).at(percent) : Adjustment.NONE;
        return new Demand(Math.round(percent * 10) / 10.0, adjustment);
    }

    /** Spaces with a car in them or held for one, as a share of all spaces. */
    private double takenNow(Long garageId) {
        long total = 0;
        long taken = 0;
        for (SpaceRepository.StatusCountRow row : spaces.countByLevelAndStatus(garageId)) {
            total += row.getTotal();
            if (row.getStatus() != SpaceStatus.FREE) {
                taken += row.getTotal();
            }
        }
        return total == 0 ? 0 : 100.0 * taken / total;
    }
}
