package com.parkpulse.billing;

import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Each garage's demand pricing ({@code demand_pricing}). */
@Repository
public class DemandPricingRepository {

    private final JdbcClient jdbc;

    public DemandPricingRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<DemandPricing> find(Long garageId) {
        return jdbc.sql("""
                select enabled, quiet_below, quiet_discount, busy_from, busy_surcharge, full_from, full_surcharge
                from demand_pricing where garage_id = ?""")
                .param(garageId)
                .query(DemandPricing.class)
                .optional();
    }

    public void save(Long garageId, DemandPricing p) {
        jdbc.sql("""
                insert into demand_pricing (garage_id, enabled, quiet_below, quiet_discount, busy_from,
                                            busy_surcharge, full_from, full_surcharge)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                on conflict (garage_id) do update set
                    enabled = excluded.enabled, quiet_below = excluded.quiet_below,
                    quiet_discount = excluded.quiet_discount, busy_from = excluded.busy_from,
                    busy_surcharge = excluded.busy_surcharge, full_from = excluded.full_from,
                    full_surcharge = excluded.full_surcharge""")
                .params(garageId, p.enabled(), p.quietBelow(), p.quietDiscount(), p.busyFrom(), p.busySurcharge(),
                        p.fullFrom(), p.fullSurcharge())
                .update();
    }
}
