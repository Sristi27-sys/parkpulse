package com.parkpulse.reservation;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.garage.Level;
import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.garage.SpaceType;
import com.parkpulse.support.TestData;
import java.util.List;
import org.junit.jupiter.api.Test;

class AlternativeSpacesTest {

    private final Level level1 = TestData.level(1L);
    private final Level level2 = TestData.level(2L);

    private Space space(long id, SpaceType type, Level level, int x) {
        return TestData.space(id, "S" + id, SpaceStatus.FREE, type, level, x, 40);
    }

    @Test
    void prefersTheSameKindThenTheSameLevelThenTheShortestWalk() {
        Space original = space(1, SpaceType.STANDARD, level1, 80);
        Space farSameLevel = space(2, SpaceType.STANDARD, level1, 800);
        Space nearSameLevel = space(3, SpaceType.STANDARD, level1, 136);
        Space otherLevel = space(4, SpaceType.STANDARD, level2, 80);
        Space ev = space(5, SpaceType.EV, level1, 192);

        List<Space> ranked = AlternativeSpaces.rank(original, List.of(ev, otherLevel, farSameLevel, nearSameLevel));

        assertThat(ranked).containsExactly(nearSameLevel, farSameLevel, otherLevel, ev);
    }

    @Test
    void keepsAccessibleSpacesForAccessibleBookings() {
        Space accessible = space(2, SpaceType.ACCESSIBLE, level1, 136);
        Space standard = space(3, SpaceType.STANDARD, level1, 800);

        assertThat(AlternativeSpaces.rank(space(1, SpaceType.STANDARD, level1, 80), List.of(accessible, standard)))
                .containsExactly(standard);
        assertThat(AlternativeSpaces.rank(space(1, SpaceType.ACCESSIBLE, level1, 80), List.of(standard, accessible)))
                .containsExactly(accessible, standard);
    }

    @Test
    void neverOffersTheOriginalSpace() {
        Space original = space(1, SpaceType.STANDARD, level1, 80);
        assertThat(AlternativeSpaces.rank(original, List.of(original))).isEmpty();
    }
}
