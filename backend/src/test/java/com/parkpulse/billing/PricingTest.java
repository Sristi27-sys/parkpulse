package com.parkpulse.billing;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PricingTest {

    @ParameterizedTest
    @CsvSource({
        "4000, 60, 4000",  // one hour
        "4000, 30, 2000",
        "4000, 45, 3000",
        "6000, 15, 1500",
        "4000, 20, 1400",  // Rs 13.33 rounds up to Rs 14
        "2000, 120, 4000"})
    void chargesProRataRoundedUpToAWholeRupee(int perHour, int minutes, int expected) {
        assertThat(Pricing.amountFor(perHour, minutes)).isEqualTo(expected);
    }

    @Test
    void findsTheGstInsideAnInclusivePrice() {
        assertThat(Pricing.gstIn(11800)).isEqualTo(1800);
        assertThat(Pricing.gstIn(2000)).isEqualTo(305);
        assertThat(Pricing.gstIn(0)).isZero();
    }
}
