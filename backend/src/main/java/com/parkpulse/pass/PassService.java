package com.parkpulse.pass;

import com.parkpulse.account.Caller;
import com.parkpulse.admin.AdminActivityLog;
import com.parkpulse.billing.PaymentMethod;
import com.parkpulse.common.ConflictException;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.GarageRepository;
import com.parkpulse.reservation.ReservationDtos;
import java.time.Clock;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Optional;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Buying monthly passes, the pass price, and whether a pass covers a booking. */
@Service
public class PassService {

    public record PassPrice(long garageId, int pricePaise) {
    }

    private final PassRepository passes;
    private final GarageRepository garages;
    private final AdminActivityLog activity;
    private final Clock clock;
    private final ZoneId zone;

    public PassService(PassRepository passes, GarageRepository garages, AdminActivityLog activity, Clock clock,
            AppProperties properties) {
        this.passes = passes;
        this.garages = garages;
        this.activity = activity;
        this.clock = clock;
        this.zone = properties.timezone();
    }

    @Transactional(readOnly = true)
    public PassPrice price(long garageId) {
        checkGarage(garageId);
        return new PassPrice(garageId, passes.price(garageId)
                .orElseThrow(() -> new ConflictException("No monthly pass is sold at this garage.")));
    }

    @Transactional
    public PassPrice setPrice(long garageId, int pricePaise, @Nullable Caller caller) {
        checkGarage(garageId);
        if (pricePaise < 100 || pricePaise > 10_000_000) {
            throw new FieldValidationException("pricePaise", "must be between ₹1 and ₹1,00,000");
        }
        Optional<Integer> before = passes.price(garageId);
        passes.setPrice(garageId, pricePaise);
        if (before.isEmpty() || before.get() != pricePaise) {
            activity.record(caller, garageId, AdminActivityLog.Action.PASS_PRICE, "Monthly pass: "
                    + before.map(p -> rupees(p) + " → ").orElse("") + rupees(pricePaise));
        }
        return new PassPrice(garageId, pricePaise);
    }

    @Transactional(readOnly = true)
    public List<MonthlyPass> mine(long userId) {
        return passes.forUser(userId);
    }

    /**
     * Buys a pass for this month or next (simulated checkout, as for bookings). {@code month} is
     * "2026-12"; one pass per car, garage and month.
     */
    @Transactional
    public MonthlyPass buy(long userId, long garageId, String plate, String month, PaymentMethod method) {
        checkGarage(garageId);
        if (method == PaymentMethod.PASS) {
            throw new FieldValidationException("method", "must be UPI, CARD or WALLET");
        }
        YearMonth thisMonth = YearMonth.now(clock.withZone(zone));
        YearMonth wanted;
        try {
            wanted = YearMonth.parse(month.strip());
        } catch (DateTimeParseException e) {
            throw new FieldValidationException("month", "must look like 2026-12");
        }
        if (wanted.isBefore(thisMonth) || wanted.isAfter(thisMonth.plusMonths(1))) {
            throw new FieldValidationException("month", "must be this month or next");
        }
        String car = ReservationDtos.normalisePlate(plate);
        if (passes.exists(garageId, car, wanted)) {
            throw new ConflictException("This car already has a pass for this garage in " + wanted + ".");
        }
        int price = price(garageId).pricePaise();
        return passes.insert(garageId, userId, car, wanted, price, method, clock.instant());
    }

    /** The pass covering a booking of this car at this garage starting then, if any. */
    @Transactional(readOnly = true)
    public Optional<MonthlyPass> covering(long garageId, String plate, Instant startsAt) {
        return passes.covering(garageId, ReservationDtos.normalisePlate(plate), YearMonth.from(startsAt.atZone(zone)));
    }

    private void checkGarage(long garageId) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
    }

    private static String rupees(int paise) {
        return paise % 100 == 0 ? "₹" + paise / 100 : String.format("₹%d.%02d", paise / 100, paise % 100);
    }
}
