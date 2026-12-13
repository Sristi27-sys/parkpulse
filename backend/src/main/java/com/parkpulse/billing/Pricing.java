package com.parkpulse.billing;

/** Price arithmetic, in whole paise. Prices include 18% GST. */
public final class Pricing {

    /** GST on parking services in India, included in every price. */
    public static final int GST_PERCENT = 18;

    private Pricing() {
    }

    /** The hourly rate pro rata for {@code minutes}, rounded up to a whole rupee. */
    public static int amountFor(int paisePerHour, int minutes) {
        long paise = (long) paisePerHour * minutes;
        long rupees = (paise + 60 * 100 - 1) / (60 * 100);
        return Math.toIntExact(rupees * 100);
    }

    /** An hourly rate changed by {@code percent} (negative is cheaper), to the nearest paisa. */
    public static int adjust(int paisePerHour, int percent) {
        return Math.toIntExact(((long) paisePerHour * (100 + percent) + 50) / 100);
    }

    /** The GST inside a GST-inclusive total, rounded to the nearest paisa. */
    public static int gstIn(int totalPaise) {
        return Math.round(totalPaise * GST_PERCENT / (100f + GST_PERCENT));
    }
}
