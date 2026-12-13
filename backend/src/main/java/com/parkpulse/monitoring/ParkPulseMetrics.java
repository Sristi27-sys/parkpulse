package com.parkpulse.monitoring;

import com.parkpulse.billing.DemandPricing;
import com.parkpulse.billing.PaymentMethod;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Business metrics, next to the HTTP, JVM and database ones Spring Boot records. In Prometheus:
 * {@code parkpulse_bookings_total}, {@code parkpulse_payments_total} and
 * {@code parkpulse_takings_rupees_total}, each by garage.
 */
@Component
public class ParkPulseMetrics {

    private final MeterRegistry registry;

    public ParkPulseMetrics(MeterRegistry registry) {
        this.registry = registry;
    }

    public void booked(Long garageId, boolean later, DemandPricing.Tier tier) {
        registry.counter("parkpulse.bookings", "garage", garageId.toString(), "start", later ? "later" : "now",
                "demand_tier", tier.name().toLowerCase(Locale.ROOT)).increment();
    }

    public void paid(Long garageId, PaymentMethod method, int amountPaise) {
        registry.counter("parkpulse.payments", "garage", garageId.toString(), "method",
                method.name().toLowerCase(Locale.ROOT)).increment();
        Counter.builder("parkpulse.takings")
                .baseUnit("rupees")
                .description("Money taken, GST included")
                .tag("garage", garageId.toString())
                .register(registry)
                .increment(amountPaise / 100.0);
    }
}
