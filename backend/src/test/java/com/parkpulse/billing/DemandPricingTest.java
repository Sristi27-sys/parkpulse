package com.parkpulse.billing;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.billing.DemandPricing.Adjustment;
import com.parkpulse.billing.DemandPricing.Tier;
import org.junit.jupiter.api.Test;

class DemandPricingTest {

    private final DemandPricing rule = DemandPricing.DEFAULT; // quiet <30 -10, busy 70 +20, full 90 +40

    @Test
    void picksTheTierByOccupancy() {
        assertThat(rule.at(0)).isEqualTo(new Adjustment(Tier.QUIET, -10));
        assertThat(rule.at(29.9)).isEqualTo(new Adjustment(Tier.QUIET, -10));
        assertThat(rule.at(30)).isEqualTo(Adjustment.NONE);
        assertThat(rule.at(69.9)).isEqualTo(Adjustment.NONE);
        assertThat(rule.at(70)).isEqualTo(new Adjustment(Tier.BUSY, 20));
        assertThat(rule.at(90)).isEqualTo(new Adjustment(Tier.FULL, 40));
        assertThat(rule.at(100)).isEqualTo(new Adjustment(Tier.FULL, 40));
    }

    @Test
    void offMeansThePlainRate() {
        DemandPricing off = new DemandPricing(false, 30, 10, 70, 20, 90, 40);
        assertThat(off.at(95)).isEqualTo(Adjustment.NONE);
        assertThat(off.at(5)).isEqualTo(Adjustment.NONE);
    }

    @Test
    void adjustsTheHourlyRateToTheNearestPaisa() {
        assertThat(Pricing.adjust(4000, 20)).isEqualTo(4800);
        assertThat(Pricing.adjust(4000, -10)).isEqualTo(3600);
        assertThat(Pricing.adjust(3333, 15)).isEqualTo(3833); // 3832.95
        assertThat(Pricing.adjust(4000, 0)).isEqualTo(4000);
        // ...and the booking is still rounded up to a whole rupee: 45 min at Rs 48/h is Rs 36.
        assertThat(Pricing.amountFor(Pricing.adjust(4000, 20), 45)).isEqualTo(3600);
    }

    @Test
    void keepsTheTiersInOrder() {
        assertThat(rule.problems()).isEmpty();
        assertThat(new DemandPricing(true, 80, 10, 70, 20, 90, 40).problems())
                .extracting(DemandPricing.Problem::field).containsExactly("quietBelow");
        assertThat(new DemandPricing(true, 30, 10, 95, 20, 90, 40).problems())
                .extracting(DemandPricing.Problem::field).contains("busyFrom");
        assertThat(new DemandPricing(true, 30, 60, 70, 20, 90, 10).problems())
                .extracting(DemandPricing.Problem::field).containsExactly("quietDiscount", "fullSurcharge");
        assertThat(new DemandPricing(true, 30, 10, 70, 20, 101, 40).problems())
                .extracting(DemandPricing.Problem::field).containsExactly("fullFrom");
    }
}
