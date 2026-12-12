package com.parkpulse.admin;

import com.parkpulse.admin.AdminDtos.GarageStats;
import com.parkpulse.admin.AdminDtos.RateUpdate;
import com.parkpulse.billing.RateRepository;
import com.parkpulse.billing.RateRepository.Rate;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.GarageRepository;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What the admin page shows and changes: a garage's day so far, and its rates. */
@Service
public class AdminService {

    private final GarageRepository garages;
    private final RateRepository rates;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final ZoneId zone;

    public AdminService(GarageRepository garages, RateRepository rates, JdbcClient jdbc, Clock clock,
            AppProperties properties) {
        this.garages = garages;
        this.rates = rates;
        this.jdbc = jdbc;
        this.clock = clock;
        this.zone = properties.timezone();
    }

    @Transactional(readOnly = true)
    public GarageStats stats(Long garageId) {
        checkGarage(garageId);
        LocalDate today = LocalDate.now(clock.withZone(zone));
        Instant from = today.atStartOfDay(zone).toInstant();
        Instant to = today.plusDays(1).atStartOfDay(zone).toInstant();
        return jdbc.sql("""
                        select count(*) filter (where r.starts_at >= :from and r.starts_at < :to),
                               count(*) filter (where r.status = 'ACTIVE'),
                               count(*) filter (where r.status = 'SCHEDULED'),
                               count(*) filter (where r.payment_status = 'PAID'
                                                  and r.paid_at >= :from and r.paid_at < :to),
                               coalesce(sum(r.amount_paise) filter (where r.payment_status = 'PAID'
                                                  and r.paid_at >= :from and r.paid_at < :to), 0)
                        from reservation r
                        join space s on s.id = r.space_id
                        join level l on l.id = s.level_id
                        where l.garage_id = :garageId""")
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .param("garageId", garageId)
                .query((rs, n) -> new GarageStats(garageId, rs.getLong(1), rs.getLong(2), rs.getLong(3),
                        rs.getLong(4), rs.getLong(5)))
                .single();
    }

    /** New bookings use the new rates; existing bookings keep the price they were quoted. */
    @Transactional
    public List<Rate> updateRates(Long garageId, List<RateUpdate> updates) {
        checkGarage(garageId);
        if (updates.isEmpty()) {
            throw new FieldValidationException("rates", "must not be empty");
        }
        if (new HashSet<>(updates.stream().map(RateUpdate::spaceType).toList()).size() != updates.size()) {
            throw new FieldValidationException("rates", "must list each kind of space once");
        }
        updates.forEach(u -> rates.upsert(garageId, u.spaceType(), u.paisePerHour()));
        return rates.forGarage(garageId);
    }

    private void checkGarage(Long garageId) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
    }
}
