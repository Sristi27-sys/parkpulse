package com.parkpulse.support;

import com.parkpulse.garage.Garage;
import com.parkpulse.garage.Level;
import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.garage.SpaceType;
import java.time.Instant;
import org.springframework.test.util.ReflectionTestUtils;

/** Builds detached entities with ids for unit tests (no database). */
public final class TestData {

    private TestData() {
    }

    public static Level level(Long id) {
        Garage garage = new Garage("Central Plaza", "Noida");
        ReflectionTestUtils.setField(garage, "id", 1L);
        Level level = new Level(garage, "Level " + id, id.intValue(), 1000, 640);
        ReflectionTestUtils.setField(level, "id", id);
        return level;
    }

    public static Space space(Long id, String code, SpaceStatus status) {
        Space space = new Space(level(1L), code, 80, 40, 52, 90, SpaceType.STANDARD);
        ReflectionTestUtils.setField(space, "id", id);
        space.changeStatus(status, Instant.parse("2026-12-12T00:00:00Z"));
        return space;
    }
}
