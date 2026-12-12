package com.parkpulse.garage;

import com.parkpulse.common.NotFoundException;
import com.parkpulse.garage.GarageDtos.GarageResponse;
import com.parkpulse.garage.GarageDtos.GarageSummaryResponse;
import com.parkpulse.garage.GarageDtos.LevelResponse;
import com.parkpulse.garage.GarageDtos.LevelSummary;
import com.parkpulse.garage.GarageDtos.SpaceResponse;
import com.parkpulse.garage.GarageDtos.StatusCounts;
import com.parkpulse.garage.SpaceRepository.StatusCountRow;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class GarageService {

    private final GarageRepository garages;
    private final LevelRepository levels;
    private final SpaceRepository spaces;

    public GarageService(GarageRepository garages, LevelRepository levels, SpaceRepository spaces) {
        this.garages = garages;
        this.levels = levels;
        this.spaces = spaces;
    }

    public List<GarageResponse> listGarages() {
        return garages.findAll().stream().map(GarageResponse::from).toList();
    }

    public List<LevelResponse> levelsOf(Long garageId) {
        requireGarage(garageId);
        return levels.findByGarageIdOrderByFloorNumber(garageId).stream()
                .map(l -> LevelResponse.from(l, garageId))
                .toList();
    }

    public List<SpaceResponse> spacesOn(Long levelId) {
        if (!levels.existsById(levelId)) {
            throw new NotFoundException("Level", levelId);
        }
        return spaces.findByLevelIdOrderByCode(levelId).stream().map(SpaceResponse::from).toList();
    }

    public GarageSummaryResponse summary(Long garageId) {
        requireGarage(garageId);
        List<Level> garageLevels = levels.findByGarageIdOrderByFloorNumber(garageId);
        Map<Long, StatusCounts> countsByLevel = countsByLevel(spaces.countByLevelAndStatus(garageId));

        StatusCounts totals = StatusCounts.EMPTY;
        List<LevelSummary> perLevel = new ArrayList<>();
        for (Level level : garageLevels) {
            StatusCounts counts = countsByLevel.getOrDefault(level.getId(), StatusCounts.EMPTY);
            perLevel.add(new LevelSummary(level.getId(), level.getName(), level.getFloorNumber(), counts));
            totals = totals.plus(counts);
        }
        return new GarageSummaryResponse(garageId, List.copyOf(perLevel), totals);
    }

    /** Folds (level, status, count) rows into one {@link StatusCounts} per level. */
    static Map<Long, StatusCounts> countsByLevel(List<StatusCountRow> rows) {
        Map<Long, Map<SpaceStatus, Long>> grouped = new HashMap<>();
        for (StatusCountRow row : rows) {
            grouped.computeIfAbsent(row.getLevelId(), id -> new EnumMap<>(SpaceStatus.class))
                    .merge(row.getStatus(), row.getTotal(), Long::sum);
        }
        Map<Long, StatusCounts> result = new HashMap<>();
        grouped.forEach((levelId, byStatus) -> result.put(levelId, StatusCounts.of(
                byStatus.getOrDefault(SpaceStatus.FREE, 0L),
                byStatus.getOrDefault(SpaceStatus.OCCUPIED, 0L),
                byStatus.getOrDefault(SpaceStatus.RESERVED, 0L))));
        return result;
    }

    private void requireGarage(Long garageId) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
    }
}
