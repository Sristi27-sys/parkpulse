package com.parkpulse.reservation;

import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceType;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;

/**
 * Orders candidate spaces for a booking whose space was taken: the same kind of space first, then
 * the same level, then the shortest walk. An accessible space is only offered to a booking that was
 * for an accessible space, so they stay free for the drivers who need them.
 */
final class AlternativeSpaces {

    private AlternativeSpaces() {
    }

    static List<Space> rank(Space original, Collection<Space> candidates) {
        return candidates.stream()
                .filter(s -> !s.getId().equals(original.getId()))
                .filter(s -> s.getType() != SpaceType.ACCESSIBLE || original.getType() == SpaceType.ACCESSIBLE)
                .sorted(Comparator
                        .comparingInt((Space s) -> s.getType() == original.getType() ? 0 : 1)
                        .thenComparingInt(s -> Math.abs(
                                s.getLevel().getFloorNumber() - original.getLevel().getFloorNumber()))
                        .thenComparingDouble(s -> distance(original, s)))
                .toList();
    }

    /** Centre to centre, in map units (only meaningful on the same level). */
    private static double distance(Space a, Space b) {
        return Math.hypot(
                (b.getX() + b.getW() / 2.0) - (a.getX() + a.getW() / 2.0),
                (b.getY() + b.getH() / 2.0) - (a.getY() + a.getH() / 2.0));
    }
}
