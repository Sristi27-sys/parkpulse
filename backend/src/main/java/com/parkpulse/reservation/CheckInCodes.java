package com.parkpulse.reservation;

import java.security.SecureRandom;
import java.util.Locale;

/**
 * Check-in codes: 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L), so about 39
 * bits of randomness. Writes are rate limited, so guessing one is not practical.
 */
final class CheckInCodes {

    private static final char[] ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789".toCharArray();
    static final int LENGTH = 8;
    private static final SecureRandom RANDOM = new SecureRandom();

    private CheckInCodes() {
    }

    static String next() {
        char[] code = new char[LENGTH];
        for (int i = 0; i < LENGTH; i++) {
            code[i] = ALPHABET[RANDOM.nextInt(ALPHABET.length)];
        }
        return new String(code);
    }

    /** Typed codes: ignore case, spaces and dashes. */
    static String normalise(String code) {
        return code.replaceAll("[\\s-]", "").toUpperCase(Locale.ROOT);
    }
}
