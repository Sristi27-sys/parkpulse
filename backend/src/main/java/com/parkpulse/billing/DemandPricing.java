package com.parkpulse.billing;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.ArrayList;
import java.util.List;

/**
 * A garage's demand pricing: quiet hours are cheaper, busy and nearly full ones dearer. Percentages
 * are of the hourly rate; occupancy thresholds are percent of spaces taken.
 */
@Schema(description = "How the hourly rate moves with occupancy")
public record DemandPricing(
        boolean enabled,
        @Schema(description = "Below this % full, the quiet discount applies") int quietBelow,
        @Schema(description = "Percent off when quiet (0-50)") int quietDiscount,
        @Schema(description = "From this % full, the busy surcharge applies") int busyFrom,
        @Schema(description = "Percent extra when busy (0-100)") int busySurcharge,
        @Schema(description = "From this % full, the full surcharge applies") int fullFrom,
        @Schema(description = "Percent extra when nearly full (0-100, at least the busy surcharge)") int fullSurcharge) {

    public enum Tier { QUIET, NORMAL, BUSY, FULL }

    /** The tier at some occupancy and the change to the hourly rate, in percent (negative is cheaper). */
    public record Adjustment(Tier tier, int percent) {
        public static final Adjustment NONE = new Adjustment(Tier.NORMAL, 0);
    }

    public record Problem(String field, String message) {
    }

    /** What new garages start with. */
    public static final DemandPricing DEFAULT = new DemandPricing(true, 30, 10, 70, 20, 90, 40);

    public Adjustment at(double occupancyPercent) {
        if (!enabled) {
            return Adjustment.NONE;
        }
        if (occupancyPercent >= fullFrom) {
            return new Adjustment(Tier.FULL, fullSurcharge);
        }
        if (occupancyPercent >= busyFrom) {
            return new Adjustment(Tier.BUSY, busySurcharge);
        }
        if (occupancyPercent < quietBelow) {
            return new Adjustment(Tier.QUIET, -quietDiscount);
        }
        return Adjustment.NONE;
    }

    /** Rules that keep the tiers in order; the same ones the table's CHECK constraints enforce. */
    public List<Problem> problems() {
        List<Problem> problems = new ArrayList<>();
        if (quietBelow < 1 || quietBelow >= busyFrom) {
            problems.add(new Problem("quietBelow", "must be at least 1 and below the busy threshold"));
        }
        if (busyFrom >= fullFrom) {
            problems.add(new Problem("busyFrom", "must be below the full threshold"));
        }
        if (fullFrom > 100) {
            problems.add(new Problem("fullFrom", "must be at most 100"));
        }
        if (quietDiscount < 0 || quietDiscount > 50) {
            problems.add(new Problem("quietDiscount", "must be between 0 and 50"));
        }
        if (busySurcharge < 0 || busySurcharge > 100) {
            problems.add(new Problem("busySurcharge", "must be between 0 and 100"));
        }
        if (fullSurcharge < busySurcharge || fullSurcharge > 100) {
            problems.add(new Problem("fullSurcharge", "must be between the busy surcharge and 100"));
        }
        return problems;
    }
}
