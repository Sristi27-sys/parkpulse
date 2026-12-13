package com.parkpulse.admin;

import com.parkpulse.admin.AdminDtos.DayTakings;
import com.parkpulse.admin.AdminDtos.GarageStats;
import com.parkpulse.admin.AdminDtos.MonthTakings;
import com.parkpulse.admin.AdminDtos.RateUpdate;
import com.parkpulse.admin.AdminDtos.DemandPricingStatus;
import com.parkpulse.billing.DemandPricing;
import com.parkpulse.billing.DemandPricingRepository;
import com.parkpulse.billing.DemandPricingService;
import com.parkpulse.billing.DemandPricingService.Demand;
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
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What the admin page shows and changes: a garage's day so far, its takings by month, and its rates. */
@Service
public class AdminService {

    private final GarageRepository garages;
    private final RateRepository rates;
    private final DemandPricingRepository demandRules;
    private final DemandPricingService demand;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final ZoneId zone;

    public AdminService(GarageRepository garages, RateRepository rates, DemandPricingRepository demandRules,
            DemandPricingService demand, JdbcClient jdbc, Clock clock, AppProperties properties) {
        this.demandRules = demandRules;
        this.demand = demand;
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

    /**
     * Takings for a month, day by day. Payments are kept for good, so any past month can be read;
     * a refunded booking no longer counts. {@code month} is "2026-12", or null for this month.
     */
    @Transactional(readOnly = true)
    public MonthTakings takings(Long garageId, String month) {
        checkGarage(garageId);
        YearMonth thisMonth = YearMonth.now(clock.withZone(zone));
        YearMonth wanted = parseMonth(month, thisMonth);
        Instant from = wanted.atDay(1).atStartOfDay(zone).toInstant();
        Instant to = wanted.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant();

        Map<LocalDate, DayTakings> byDay = new HashMap<>();
        jdbc.sql("""
                        select (r.paid_at at time zone :zone)::date, count(*), sum(r.amount_paise)
                        from reservation r
                        join space s on s.id = r.space_id
                        join level l on l.id = s.level_id
                        where l.garage_id = :garageId
                          and r.payment_status = 'PAID'
                          and r.paid_at >= :from and r.paid_at < :to
                        group by 1""")
                .param("zone", zone.getId())
                .param("garageId", garageId)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .query((rs, n) -> new DayTakings(rs.getObject(1, LocalDate.class), rs.getLong(2), rs.getLong(3)))
                .list()
                .forEach(day -> byDay.put(day.date(), day));

        List<DayTakings> days = wanted.atDay(1).datesUntil(wanted.plusMonths(1).atDay(1))
                .map(date -> byDay.getOrDefault(date, new DayTakings(date, 0, 0)))
                .toList();
        return new MonthTakings(garageId, wanted.toString(),
                days.stream().mapToLong(DayTakings::paid).sum(),
                days.stream().mapToLong(DayTakings::revenuePaise).sum(),
                days);
    }

    private static YearMonth parseMonth(String month, YearMonth thisMonth) {
        if (month == null || month.isBlank()) {
            return thisMonth;
        }
        YearMonth parsed;
        try {
            parsed = YearMonth.parse(month.strip());
        } catch (DateTimeParseException e) {
            throw new FieldValidationException("month", "must look like 2026-12");
        }
        if (parsed.isAfter(thisMonth)) {
            throw new FieldValidationException("month", "must not be after this month");
        }
        return parsed;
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

    /** The garage's demand pricing and what it means right now. */
    public DemandPricingStatus demandPricing(Long garageId) {
        checkGarage(garageId);
        Demand now = demand.demandAt(garageId, clock.instant());
        return new DemandPricingStatus(demand.rule(garageId), now.percent(), now.adjustment());
    }

    public DemandPricingStatus updateDemandPricing(Long garageId, DemandPricing rule) {
        checkGarage(garageId);
        rule.problems().stream().findFirst().ifPresent(p -> {
            throw new FieldValidationException(p.field(), p.message());
        });
        demandRules.save(garageId, rule);
        return demandPricing(garageId);
    }

    private void checkGarage(Long garageId) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
    }
}
