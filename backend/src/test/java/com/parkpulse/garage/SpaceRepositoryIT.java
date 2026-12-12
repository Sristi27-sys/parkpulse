package com.parkpulse.garage;

import static org.assertj.core.api.Assertions.assertThat;

import com.parkpulse.garage.SpaceRepository.StatusCountRow;
import com.parkpulse.support.PostgresIntegrationTest;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class SpaceRepositoryIT extends PostgresIntegrationTest {

    @Autowired
    private SpaceRepository spaces;

    @Autowired
    private LevelRepository levels;

    @Autowired
    private TestEntityManager em;

    @Test
    void levelsAreOrderedByFloor() {
        assertThat(levels.findByGarageIdOrderByFloorNumber(1L))
                .extracting(Level::getName)
                .containsExactly("Level 1", "Level 2");
    }

    @Test
    void spacesOfALevelAreOrderedByCode() {
        List<Space> level1 = spaces.findByLevelIdOrderByCode(1L);

        assertThat(level1).hasSize(60);
        assertThat(level1.getFirst().getCode()).isEqualTo("L1-A01");
        assertThat(level1.getLast().getCode()).isEqualTo("L1-D15");
        assertThat(level1).allSatisfy(s -> assertThat(s.getLevelId()).isEqualTo(1L));
    }

    @Test
    void statusCountsCoverEverySpaceOfTheGarage() {
        List<StatusCountRow> rows = spaces.countByLevelAndStatus(1L);

        assertThat(rows.stream().mapToLong(StatusCountRow::getTotal).sum()).isEqualTo(120);
        assertThat(rows).extracting(StatusCountRow::getLevelId).containsOnly(1L, 2L);
    }

    @Test
    void changingStatusBumpsTheOptimisticLockVersion() {
        Space space = spaces.findByLevelIdOrderByCode(1L).getFirst();
        long before = space.getVersion();

        space.changeStatus(SpaceStatus.RESERVED, Instant.now());
        em.flush();

        assertThat(space.getVersion()).isEqualTo(before + 1);
    }
}
