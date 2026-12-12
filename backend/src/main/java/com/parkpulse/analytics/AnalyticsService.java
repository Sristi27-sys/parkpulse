package com.parkpulse.analytics;

import com.parkpulse.analytics.HourlyOccupancyCalculator.Change;
import com.parkpulse.analytics.HourlyOccupancyResponse.HourPoint;
import com.parkpulse.analytics.HourlyOccupancyResponse.Series;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.GarageRepository;
import com.parkpulse.garage.Level;
import com.parkpulse.garage.LevelRepository;
import com.parkpulse.garage.OccupancyEventRepository;
import com.parkpulse.garage.OccupancyEventRepository.LevelEventRow;
import com.parkpulse.garage.OccupancyEventRepository.LevelOccupiedRow;
import com.parkpulse.garage.OccupancyEventType;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceRepository.StatusCountRow;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AnalyticsService {

    private final GarageRepository garages;
    private final LevelRepository levels;
    private final SpaceRepository spaces;
    private final OccupancyEventRepository events;
    private final Clock clock;
    private final ZoneId zone;

    public AnalyticsService(GarageRepository garages, LevelRepository levels, SpaceRepository spaces,
            OccupancyEventRepository events, Clock clock, AppProperties properties) {
        this.garages = garages;
        this.levels = levels;
        this.spaces = spaces;
        this.events = events;
        this.clock = clock;
        this.zone = properties.timezone();
    }

    public LocalDate today() {
        return LocalDate.now(clock.withZone(zone));
    }

    public HourlyOccupancyResponse hourly(Long garageId, LocalDate date) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
        Instant dayStart = date.atStartOfDay(zone).toInstant();
        Instant dayEnd = date.plusDays(1).atStartOfDay(zone).toInstant();
        Instant now = clock.instant();

        Map<Long, Long> spacesPerLevel = spaces.countByLevelAndStatus(garageId).stream()
                .collect(Collectors.groupingBy(StatusCountRow::getLevelId,
                        Collectors.summingLong(StatusCountRow::getTotal)));
        Map<Long, Long> occupiedAtStart = events.countOccupiedAt(garageId, dayStart).stream()
                .collect(Collectors.toMap(LevelOccupiedRow::getLevelId, LevelOccupiedRow::getOccupied));
        Map<Long, List<Change>> changesPerLevel = events.findGarageEvents(garageId, dayStart, dayEnd).stream()
                .collect(Collectors.groupingBy(LevelEventRow::getLevelId,
                        Collectors.mapping(AnalyticsService::toChange, Collectors.toList())));

        List<Series> perLevel = new ArrayList<>();
        long allSpaces = 0;
        long allOccupied = 0;
        List<Change> allChanges = new ArrayList<>();
        for (Level level : levels.findByGarageIdOrderByFloorNumber(garageId)) {
            long total = spacesPerLevel.getOrDefault(level.getId(), 0L);
            long occupied = occupiedAtStart.getOrDefault(level.getId(), 0L);
            List<Change> changes = changesPerLevel.getOrDefault(level.getId(), List.of());
            perLevel.add(series(level.getId(), level.getName(),
                    HourlyOccupancyCalculator.hourly(date, zone, now, total, occupied, changes)));
            allSpaces += total;
            allOccupied += occupied;
            allChanges.addAll(changes);
        }
        Series overall = series(null, "All levels",
                HourlyOccupancyCalculator.hourly(date, zone, now, allSpaces, allOccupied, allChanges));

        return new HourlyOccupancyResponse(garageId, date, zone.getId(), overall, List.copyOf(perLevel));
    }

    private static Change toChange(LevelEventRow row) {
        return new Change(row.getOccurredAt(), row.getType() == OccupancyEventType.ARRIVED ? 1 : -1);
    }

    private static Series series(Long levelId, String name, List<Double> hourly) {
        List<HourPoint> points = IntStream.range(0, hourly.size())
                .mapToObj(h -> new HourPoint(h, hourly.get(h)))
                .toList();
        int peak = HourlyOccupancyCalculator.peakHour(hourly);
        return new Series(levelId, name, points, peak < 0 ? null : points.get(peak));
    }
}
