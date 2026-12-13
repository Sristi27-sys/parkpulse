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
import com.parkpulse.garage.SpaceStatus;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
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
    /** Past days' hourly occupancy per garage; complete days do not change, so keep them until midnight. */
    private final Map<Long, History> histories = new ConcurrentHashMap<>();

    /** How many past days the forecast learns from. */
    static final int HISTORY_DAYS = 7;

    private record History(LocalDate today, List<List<Double>> days) {
    }

    /** Busiest-hours grids per garage and number of weeks, kept until midnight like the history. */
    private final Map<String, BusyHoursResponse> busyHours = new ConcurrentHashMap<>();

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

    /**
     * Average occupancy by day of the week and hour over the past {@code weeks} whole weeks, from the
     * days that have sensor data (so a garage that is new does not look empty).
     */
    public BusyHoursResponse busyHours(Long garageId, int weeks) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
        LocalDate today = today();
        String key = garageId + "/" + weeks + "/" + today;
        BusyHoursResponse cached = busyHours.get(key);
        if (cached != null) {
            return cached;
        }
        LocalDate first = today.minusDays(weeks * 7L);
        List<LocalDate> days = events.daysWithEvents(garageId, first.atStartOfDay(zone).toInstant(),
                        today.atStartOfDay(zone).toInstant(), zone.getId()).stream()
                .map(LocalDate::parse)
                .toList();
        double[][] sum = new double[7][24];
        int[][] count = new int[7][24];
        for (LocalDate day : days) {
            int dow = day.getDayOfWeek().getValue() - 1;
            for (HourPoint p : hourly(garageId, day).overall().hours()) {
                if (p.occupancyPercent() != null) {
                    sum[dow][p.hour()] += p.occupancyPercent();
                    count[dow][p.hour()]++;
                }
            }
        }
        List<BusyHoursResponse.Cell> cells = new ArrayList<>();
        for (int dow = 0; dow < 7; dow++) {
            for (int hour = 0; hour < 24; hour++) {
                Double percent = count[dow][hour] == 0 ? null
                        : Math.round(sum[dow][hour] / count[dow][hour] * 10) / 10.0;
                cells.add(new BusyHoursResponse.Cell(dow + 1, hour, percent));
            }
        }
        BusyHoursResponse result = new BusyHoursResponse(garageId, zone.getId(), weeks, days.size(), List.copyOf(cells));
        busyHours.keySet().removeIf(k -> !k.endsWith("/" + today));
        busyHours.put(key, result);
        return result;
    }

    public ForecastResponse forecast(Long garageId, int hours) {
        if (!garages.existsById(garageId)) {
            throw new NotFoundException("Garage", garageId);
        }
        Instant now = clock.instant();
        ZonedDateTime local = now.atZone(zone);
        List<List<Double>> history = historyOf(garageId, local.toLocalDate());

        long total = 0;
        long occupied = 0;
        for (StatusCountRow row : spaces.countByLevelAndStatus(garageId)) {
            total += row.getTotal();
            if (row.getStatus() == SpaceStatus.OCCUPIED) {
                occupied += row.getTotal();
            }
        }
        double current = total == 0 ? 0 : 100.0 * occupied / total;

        ZonedDateTime hourStart = local.truncatedTo(ChronoUnit.HOURS);
        List<ForecastResponse.ForecastHour> points = new ArrayList<>();
        List<OccupancyForecaster.Point> forecast =
                OccupancyForecaster.forecast(history, local.getHour(), current, hours);
        for (int k = 0; k < forecast.size(); k++) {
            OccupancyForecaster.Point p = forecast.get(k);
            points.add(new ForecastResponse.ForecastHour(hourStart.plusHours(k + 1L).toInstant(), p.hour(),
                    p.percent(), p.low(), p.high()));
        }
        int basedOnDays = (int) history.stream().filter(day -> day.stream().anyMatch(Objects::nonNull)).count();
        return new ForecastResponse(garageId, zone.getId(), now, Math.round(current * 10) / 10.0, basedOnDays,
                List.copyOf(points));
    }

    /**
     * Expected occupancy (percent) in the hour that contains {@code at}: the forecast for that hour,
     * however far ahead, since the forecaster repeats the daily pattern once today's shift fades.
     * Null when {@code at} falls in the current hour: the caller knows the present better.
     */
    public Double expectedPercent(Long garageId, Instant at) {
        ZonedDateTime hourStart = clock.instant().atZone(zone).truncatedTo(ChronoUnit.HOURS);
        long ahead = Duration.between(hourStart, at.atZone(zone).truncatedTo(ChronoUnit.HOURS)).toHours();
        if (ahead <= 0) {
            return null;
        }
        List<ForecastResponse.ForecastHour> hours = forecast(garageId, (int) Math.min(ahead, 8 * 24)).hours();
        return hours.get(hours.size() - 1).percent();
    }

    private List<List<Double>> historyOf(Long garageId, LocalDate today) {
        History cached = histories.get(garageId);
        if (cached != null && cached.today().equals(today)) {
            return cached.days();
        }
        List<List<Double>> days = new ArrayList<>();
        for (int d = HISTORY_DAYS; d >= 1; d--) {
            days.add(hourly(garageId, today.minusDays(d)).overall().hours().stream()
                    .map(HourPoint::occupancyPercent)
                    .toList());
        }
        histories.put(garageId, new History(today, List.copyOf(days)));
        return days;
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
