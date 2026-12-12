package com.parkpulse.simulator;

/**
 * How busy the garage "wants" to be. Pure functions, so they are easy to test.
 *
 * <p>The target occupancy follows a weekday commuter pattern in local time: quiet at night, a
 * morning rush 09:00-11:00, a midday plateau, and the busiest stretch 17:00-20:00. The simulator
 * nudges the real occupancy towards the target: the further below it, the more likely the next
 * event is an arrival.
 */
public final class SimulatorWeighting {

    /** Target share of spaces in use (occupied or reserved) for each local hour, 0-23. */
    private static final double[] TARGET_BY_HOUR = {
        0.12, 0.10, 0.08, 0.08, 0.08, 0.10, // 00-05 night
        0.20, 0.38, 0.62,                   // 06-08 morning build-up
        0.85, 0.90, 0.85,                   // 09-11 morning rush
        0.70, 0.66, 0.64, 0.66, 0.72,       // 12-16 midday
        0.88, 0.93, 0.93, 0.86,             // 17-20 evening rush
        0.55, 0.32, 0.18                    // 21-23 winding down
    };

    /** How strongly the gap to the target pulls on the arrival probability. */
    private static final double PULL = 2.5;
    private static final double MIN_PROBABILITY = 0.05;
    private static final double MAX_PROBABILITY = 0.95;

    private SimulatorWeighting() {
    }

    public static double targetOccupancy(int localHour) {
        if (localHour < 0 || localHour > 23) {
            throw new IllegalArgumentException("hour must be 0-23, was " + localHour);
        }
        return TARGET_BY_HOUR[localHour];
    }

    /**
     * Probability that the next event is an arrival (otherwise a departure). 0.5 when the garage is
     * exactly at target, higher below it, lower above it, never fully 0 or 1 so it stays lively.
     */
    public static double arrivalProbability(double currentOccupancy, double targetOccupancy) {
        double p = 0.5 + (targetOccupancy - currentOccupancy) * PULL;
        return Math.max(MIN_PROBABILITY, Math.min(MAX_PROBABILITY, p));
    }
}
