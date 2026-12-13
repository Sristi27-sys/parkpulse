package com.parkpulse.admin;

import com.parkpulse.account.Caller;
import com.parkpulse.admin.AdminActivityLog.Action;
import com.parkpulse.admin.AdminDtos.DayTakings;
import com.parkpulse.admin.AdminDtos.GarageStats;
import com.parkpulse.admin.AdminDtos.MonthTakings;
import com.parkpulse.admin.AdminDtos.RateUpdate;
import com.parkpulse.admin.AdminDtos.DemandPricingStatus;
import com.parkpulse.billing.DemandPricing;
import com.parkpulse.billing.DemandPricingRepository;
import com.parkpulse.billing.DemandPricingService;
import com.parkpulse.billing.DemandPricingService.Demand;
import com.parkpulse.billing.Pricing;
import com.parkpulse.billing.RateRepository;
import com.parkpulse.billing.RateRepository.Rate;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.GarageRepository;
import com.parkpulse.garage.SpaceType;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.function.ToIntFunction;
import org.springframework.lang.Nullable;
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
    private final AdminActivityLog activity;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final ZoneId zone;

    public AdminService(GarageRepository garages, RateRepository rates, DemandPricingRepository demandRules,
            DemandPricingService demand, AdminActivityLog activity, JdbcClient jdbc, Clock clock,
            AppProperties properties) {
        this.activity = activity;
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
                               count(*) filter (where r.payment_status = 'PAID' and r.amount_paise > 0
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
                          and r.payment_status = 'PAID' and r.amount_paise > 0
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
        long[] passes = jdbc.sql("""
                        select count(*), coalesce(sum(price_paise), 0) from monthly_pass
                        where garage_id = :garageId and paid_at >= :from and paid_at < :to""")
                .param("garageId", garageId)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .query((rs, n) -> new long[] {rs.getLong(1), rs.getLong(2)})
                .single();
        return new MonthTakings(garageId, wanted.toString(),
                days.stream().mapToLong(DayTakings::paid).sum(),
                days.stream().mapToLong(DayTakings::revenuePaise).sum(),
                days, passes[0], passes[1]);
    }

    /** A month's paid bookings as CSV, one row each (no driver details), for the accounts. */
    @Transactional(readOnly = true)
    public TakingsCsv takingsCsv(Long garageId, String month) {
        checkGarage(garageId);
        YearMonth wanted = parseMonth(month, YearMonth.now(clock.withZone(zone)));
        Instant from = wanted.atDay(1).atStartOfDay(zone).toInstant();
        Instant to = wanted.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant();
        DateTimeFormatter local = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(zone);
        StringBuilder csv = new StringBuilder(
                "receipt_number,paid_at,space,space_type,starts_at,minutes,amount_inr,gst_inr,method\r\n");
        jdbc.sql("""
                        select r.receipt_number, r.paid_at, s.code, s.type, r.starts_at,
                               extract(epoch from (r.expires_at - r.starts_at))::int / 60, r.amount_paise,
                               r.payment_method
                        from reservation r
                        join space s on s.id = r.space_id
                        join level l on l.id = s.level_id
                        where l.garage_id = :garageId
                          and r.payment_status = 'PAID' and r.amount_paise > 0
                          and r.paid_at >= :from and r.paid_at < :to
                        order by r.paid_at, r.id""")
                .param("garageId", garageId)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .query((rs, n) -> {
                    int amount = rs.getInt(7);
                    return String.join(",", csvField(rs.getString(1)),
                            local.format(rs.getTimestamp(2).toInstant()), csvField(rs.getString(3)), rs.getString(4),
                            local.format(rs.getTimestamp(5).toInstant()), String.valueOf(rs.getInt(6)),
                            decimal(amount), decimal(Pricing.gstIn(amount)), rs.getString(8));
                })
                .list()
                .forEach(row -> csv.append(row).append("\r\n"));
        // Monthly passes sold: no space or time slot, "MONTHLY_PASS" as the kind.
        jdbc.sql("""
                        select pass_number, paid_at, month, price_paise, payment_method from monthly_pass
                        where garage_id = :garageId and paid_at >= :from and paid_at < :to
                        order by paid_at, id""")
                .param("garageId", garageId)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .query((rs, n) -> {
                    int amount = rs.getInt(4);
                    return String.join(",", csvField(rs.getString(1)), local.format(rs.getTimestamp(2).toInstant()),
                            "", "MONTHLY_PASS", rs.getDate(3).toLocalDate() + " 00:00", "", decimal(amount),
                            decimal(Pricing.gstIn(amount)), rs.getString(5));
                })
                .list()
                .forEach(row -> csv.append(row).append("\r\n"));
        return new TakingsCsv("parkpulse-garage-" + garageId + "-" + wanted + ".csv", csv.toString());
    }

    public record TakingsCsv(String filename, String body) {
    }

    /** Quotes a field if it needs it, and defuses a leading formula character for spreadsheets. */
    static String csvField(@Nullable String value) {
        if (value == null) {
            return "";
        }
        String safe = !value.isEmpty() && "=+-@".indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
        boolean quote = safe.chars().anyMatch(c -> c == ',' || c == '"' || c == '\r' || c == '\n');
        return quote ? '"' + safe.replace("\"", "\"\"") + '"' : safe;
    }

    private static String decimal(int paise) {
        return String.format("%d.%02d", paise / 100, paise % 100);
    }

    private static String rupees(int paise) {
        return paise % 100 == 0 ? "₹" + paise / 100 : "₹" + decimal(paise);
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
    public List<Rate> updateRates(Long garageId, List<RateUpdate> updates, @Nullable Caller caller) {
        checkGarage(garageId);
        if (updates.isEmpty()) {
            throw new FieldValidationException("rates", "must not be empty");
        }
        if (new HashSet<>(updates.stream().map(RateUpdate::spaceType).toList()).size() != updates.size()) {
            throw new FieldValidationException("rates", "must list each kind of space once");
        }
        Map<SpaceType, Integer> before = new HashMap<>();
        rates.forGarage(garageId).forEach(r -> before.put(r.spaceType(), r.paisePerHour()));
        updates.forEach(u -> rates.upsert(garageId, u.spaceType(), u.paisePerHour()));
        List<String> changes = new ArrayList<>();
        for (RateUpdate u : updates) {
            Integer old = before.get(u.spaceType());
            if (old == null || old != u.paisePerHour()) {
                changes.add(typeName(u.spaceType()) + " " + (old == null ? "" : rupees(old) + " → ")
                        + rupees(u.paisePerHour()) + " an hour");
            }
        }
        if (!changes.isEmpty()) {
            activity.record(caller, garageId, Action.RATES, "Rates: " + String.join(", ", changes));
        }
        return rates.forGarage(garageId);
    }

    /** The garage's demand pricing and what it means right now. */
    public DemandPricingStatus demandPricing(Long garageId) {
        checkGarage(garageId);
        Demand now = demand.demandAt(garageId, clock.instant());
        return new DemandPricingStatus(demand.rule(garageId), now.percent(), now.adjustment());
    }

    @Transactional
    public DemandPricingStatus updateDemandPricing(Long garageId, DemandPricing rule, @Nullable Caller caller) {
        checkGarage(garageId);
        rule.problems().stream().findFirst().ifPresent(p -> {
            throw new FieldValidationException(p.field(), p.message());
        });
        DemandPricing before = demand.rule(garageId);
        demandRules.save(garageId, rule);
        String changes = demandChanges(before, rule);
        if (!changes.isEmpty()) {
            activity.record(caller, garageId, Action.DEMAND_PRICING, "Demand pricing: " + changes);
        }
        return demandPricing(garageId);
    }

    /** "turned off" or "busy surcharge 20% → 25%, ..." ; empty when nothing changed. */
    static String demandChanges(DemandPricing before, DemandPricing after) {
        if (before.enabled() != after.enabled() && !after.enabled()) {
            return "turned off";
        }
        List<String> changes = new ArrayList<>();
        if (before.enabled() != after.enabled()) {
            changes.add("turned on");
        }
        record Field(String name, ToIntFunction<DemandPricing> value) {
        }
        for (Field f : List.of(new Field("quiet below", DemandPricing::quietBelow),
                new Field("quiet discount", DemandPricing::quietDiscount),
                new Field("busy from", DemandPricing::busyFrom),
                new Field("busy surcharge", DemandPricing::busySurcharge),
                new Field("nearly full from", DemandPricing::fullFrom),
                new Field("nearly full surcharge", DemandPricing::fullSurcharge))) {
            int was = f.value().applyAsInt(before);
            int now = f.value().applyAsInt(after);
            if (was != now) {
                changes.add(f.name() + " " + was + "% → " + now + "%");
            }
        }
        return String.join(", ", changes);
    }

    private static String typeName(SpaceType type) {
        return switch (type) {
            case STANDARD -> "Standard";
            case EV -> "EV charging";
            case ACCESSIBLE -> "Accessible";
        };
    }

    private void checkGarage(Long garageId) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
    }
}
