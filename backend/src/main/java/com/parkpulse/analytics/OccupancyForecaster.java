package com.parkpulse.analytics;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * A simple, explainable forecast: for each coming hour, the average occupancy at that hour over
 * the last week (the low and high of those days give the range), shifted by how far today differs
 * from the usual right now. That shift fades with each hour ahead, back to the usual pattern.
 */
public final class OccupancyForecaster {

    /** How much of today's difference from the usual carries over to each further hour. */
    static final double CARRY_OVER = 0.7;

    public record Point(int hour, double percent, double low, double high) {
    }

    private OccupancyForecaster() {
    }

    /**
     * @param history        past days, each 24 hourly occupancy percentages (null where unknown)
     * @param currentHour    the garage-local hour now (0-23)
     * @param currentPercent occupancy right now
     * @param hours          how many hours ahead, starting with the next full hour
     */
    public static List<Point> forecast(List<List<Double>> history, int currentHour, double currentPercent,
            int hours) {
        double[] mean = new double[24];
        double[] low = new double[24];
        double[] high = new double[24];
        boolean[] known = new boolean[24];
        for (int h = 0; h < 24; h++) {
            final int hour = h;
            List<Double> values = history.stream()
                    .map(day -> hour < day.size() ? day.get(hour) : null)
                    .filter(Objects::nonNull)
                    .toList();
            if (!values.isEmpty()) {
                known[h] = true;
                mean[h] = values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
                low[h] = values.stream().mapToDouble(Double::doubleValue).min().orElse(0);
                high[h] = values.stream().mapToDouble(Double::doubleValue).max().orElse(0);
            }
        }
        double shift = known[currentHour] ? currentPercent - mean[currentHour] : 0;

        List<Point> points = new ArrayList<>(hours);
        for (int k = 1; k <= hours; k++) {
            int hour = (currentHour + k) % 24;
            if (!known[hour]) {
                // No history for this hour: the best guess is that things stay as they are.
                double now = round(clamp(currentPercent));
                points.add(new Point(hour, now, now, now));
                continue;
            }
            double carried = shift * Math.pow(CARRY_OVER, k);
            double percent = clamp(mean[hour] + carried);
            double from = Math.min(clamp(low[hour] + carried), percent);
            double to = Math.max(clamp(high[hour] + carried), percent);
            points.add(new Point(hour, round(percent), round(from), round(to)));
        }
        return points;
    }

    private static double clamp(double percent) {
        return Math.max(0, Math.min(100, percent));
    }

    private static double round(double value) {
        return Math.round(value * 10) / 10.0;
    }
}
