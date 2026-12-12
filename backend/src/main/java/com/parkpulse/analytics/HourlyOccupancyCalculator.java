package com.parkpulse.analytics;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Turns a day of ARRIVED / LEFT events into occupancy % per local hour.
 *
 * <p>Each hour's value is time-weighted: 30 minutes at 40 cars and 30 minutes at 60 cars on a
 * 100-space level is 50%. Hours that have not started yet are {@code null}; the current hour is
 * averaged up to {@code now}.
 */
public final class HourlyOccupancyCalculator {

    /** +1 when a car arrives, -1 when it leaves. */
    public record Change(Instant at, int delta) {
    }

    private HourlyOccupancyCalculator() {
    }

    public static List<Double> hourly(LocalDate date, ZoneId zone, Instant now, long totalSpaces,
            long occupiedAtStartOfDay, List<Change> changes) {
        List<Change> sorted = changes.stream().sorted(Comparator.comparing(Change::at)).toList();
        Instant dayStart = date.atStartOfDay(zone).toInstant();
        Instant dayEnd = date.plusDays(1).atStartOfDay(zone).toInstant();

        List<Double> result = new ArrayList<>(24);
        long occupied = occupiedAtStartOfDay;
        int next = 0;
        // Skip anything before the day; the caller's occupiedAtStartOfDay already reflects it.
        while (next < sorted.size() && sorted.get(next).at().isBefore(dayStart)) {
            next++;
        }

        for (int hour = 0; hour < 24; hour++) {
            Instant hourStart = date.atStartOfDay(zone).plusHours(hour).toInstant();
            if (!hourStart.isBefore(now) || !hourStart.isBefore(dayEnd)) {
                result.add(null);
                continue;
            }
            Instant hourEnd = min(min(hourStart.plus(Duration.ofHours(1)), dayEnd), now);

            double occupiedMillis = 0;
            Instant cursor = hourStart;
            while (next < sorted.size() && sorted.get(next).at().isBefore(hourEnd)) {
                Change change = sorted.get(next++);
                occupiedMillis += clamp(occupied, totalSpaces) * Duration.between(cursor, change.at()).toMillis();
                occupied += change.delta();
                cursor = change.at();
            }
            occupiedMillis += clamp(occupied, totalSpaces) * Duration.between(cursor, hourEnd).toMillis();

            long spanMillis = Duration.between(hourStart, hourEnd).toMillis();
            result.add(percent(occupiedMillis, spanMillis, totalSpaces));
        }
        return result;
    }

    /** The hour with the highest occupancy, or -1 when no hour has a value yet. Ties go to the earlier hour. */
    public static int peakHour(List<Double> hourly) {
        int peak = -1;
        for (int hour = 0; hour < hourly.size(); hour++) {
            Double value = hourly.get(hour);
            if (value != null && (peak < 0 || value > hourly.get(peak))) {
                peak = hour;
            }
        }
        return peak;
    }

    private static Double percent(double occupiedMillis, long spanMillis, long totalSpaces) {
        if (totalSpaces <= 0 || spanMillis <= 0) {
            return 0.0;
        }
        double value = occupiedMillis / spanMillis / totalSpaces * 100.0;
        return Math.round(value * 10.0) / 10.0;
    }

    private static long clamp(long occupied, long total) {
        return Math.max(0, Math.min(occupied, total));
    }

    private static Instant min(Instant a, Instant b) {
        return a.isBefore(b) ? a : b;
    }
}
