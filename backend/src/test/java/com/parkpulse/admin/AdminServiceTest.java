package com.parkpulse.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.billing.DemandPricing;
import org.junit.jupiter.api.Test;

class AdminServiceTest {

    @Test
    void csvFieldsAreQuotedAndDefused() {
        assertThat(AdminService.csvField("PP-20261213-000001")).isEqualTo("PP-20261213-000001");
        assertThat(AdminService.csvField("a,b")).isEqualTo("\"a,b\"");
        assertThat(AdminService.csvField("say \"hi\"")).isEqualTo("\"say \"\"hi\"\"\"");
        assertThat(AdminService.csvField("=SUM(A1)")).isEqualTo("'=SUM(A1)");
        assertThat(AdminService.csvField(null)).isEmpty();
    }

    @Test
    void describesDemandPricingChanges() {
        DemandPricing before = DemandPricing.DEFAULT;
        assertThat(AdminService.demandChanges(before, before)).isEmpty();
        assertThat(AdminService.demandChanges(before, new DemandPricing(true, 30, 10, 75, 25, 90, 40)))
                .isEqualTo("busy from 70% → 75%, busy surcharge 20% → 25%");
        assertThat(AdminService.demandChanges(before, new DemandPricing(false, 30, 10, 75, 25, 90, 40)))
                .isEqualTo("turned off");
        assertThat(AdminService.demandChanges(new DemandPricing(false, 30, 10, 70, 20, 90, 40), before))
                .isEqualTo("turned on");
    }
}
