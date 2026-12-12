package com.parkpulse.garage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.parkpulse.common.NotFoundException;
import com.parkpulse.garage.GarageDtos.GarageSummaryResponse;
import com.parkpulse.garage.GarageDtos.StatusCounts;
import com.parkpulse.garage.SpaceRepository.StatusCountRow;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class GarageServiceTest {

    private final GarageRepository garages = mock(GarageRepository.class);
    private final LevelRepository levels = mock(LevelRepository.class);
    private final SpaceRepository spaces = mock(SpaceRepository.class);
    private final GarageService service = new GarageService(garages, levels, spaces);

    private Level level1;
    private Level level2;

    @BeforeEach
    void setUp() {
        Garage garage = new Garage("Central Plaza", "Noida", "Sector 18, Noida", 28.5708, 77.3261);
        level1 = withId(new Level(garage, "Level 1", 1, 1000, 640), 10L);
        level2 = withId(new Level(garage, "Level 2", 2, 1000, 640), 20L);
    }

    @Test
    void summaryCountsEachLevelAndAddsTotals() {
        when(garages.existsById(1L)).thenReturn(true);
        when(levels.findByGarageIdOrderByFloorNumber(1L)).thenReturn(List.of(level1, level2));
        when(spaces.countByLevelAndStatus(1L)).thenReturn(List.of(
                row(10L, SpaceStatus.FREE, 30),
                row(10L, SpaceStatus.OCCUPIED, 25),
                row(10L, SpaceStatus.RESERVED, 5),
                row(20L, SpaceStatus.FREE, 60)));

        GarageSummaryResponse summary = service.summary(1L);

        assertThat(summary.levels()).hasSize(2);
        assertThat(summary.levels().get(0).counts()).isEqualTo(StatusCounts.of(30, 25, 5));
        assertThat(summary.levels().get(1).counts()).isEqualTo(StatusCounts.of(60, 0, 0));
        assertThat(summary.totals()).isEqualTo(StatusCounts.of(90, 25, 5));
        assertThat(summary.totals().total()).isEqualTo(120);
    }

    @Test
    void summaryOfALevelWithoutSpacesIsAllZeros() {
        when(garages.existsById(1L)).thenReturn(true);
        when(levels.findByGarageIdOrderByFloorNumber(1L)).thenReturn(List.of(level1));
        when(spaces.countByLevelAndStatus(1L)).thenReturn(List.of());

        assertThat(service.summary(1L).levels().getFirst().counts()).isEqualTo(StatusCounts.EMPTY);
    }

    @Test
    void unknownGarageIsNotFound() {
        when(garages.existsById(99L)).thenReturn(false);

        assertThatThrownBy(() -> service.levelsOf(99L))
                .isInstanceOf(NotFoundException.class)
                .hasMessage("Garage 99 was not found");
        assertThatThrownBy(() -> service.summary(99L)).isInstanceOf(NotFoundException.class);
    }

    @Test
    void unknownLevelIsNotFound() {
        when(levels.existsById(7L)).thenReturn(false);

        assertThatThrownBy(() -> service.spacesOn(7L))
                .isInstanceOf(NotFoundException.class)
                .hasMessage("Level 7 was not found");
    }

    private static Level withId(Level level, Long id) {
        ReflectionTestUtils.setField(level, "id", id);
        return level;
    }

    private static StatusCountRow row(Long levelId, SpaceStatus status, long total) {
        return new StatusCountRow() {
            @Override
            public Long getLevelId() {
                return levelId;
            }

            @Override
            public SpaceStatus getStatus() {
                return status;
            }

            @Override
            public long getTotal() {
                return total;
            }
        };
    }
}
