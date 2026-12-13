package com.parkpulse.mail;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ReceiptMailerTest {

    @Test
    void rupeesKeepTwoDigitsOfPaise() {
        assertThat(ReceiptMailer.rupees(12345)).isEqualTo("₹123.45");
        assertThat(ReceiptMailer.rupees(5000)).isEqualTo("₹50.00");
        assertThat(ReceiptMailer.rupees(7)).isEqualTo("₹0.07");
    }
}
