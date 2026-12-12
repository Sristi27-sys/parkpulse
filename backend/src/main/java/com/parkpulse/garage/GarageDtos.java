package com.parkpulse.garage;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;

/** Response bodies for the garage, level and space endpoints. */
public final class GarageDtos {

    private GarageDtos() {
    }

    public record GarageResponse(Long id, String name, String city, String address, double latitude,
            double longitude) {
        static GarageResponse from(Garage g) {
            return new GarageResponse(g.getId(), g.getName(), g.getCity(), g.getAddress(), g.getLatitude(),
                    g.getLongitude());
        }
    }

    @Schema(description = "A level; width and height are map units used to scale the floor map")
    public record LevelResponse(Long id, Long garageId, String name, int floorNumber, int width, int height) {
        static LevelResponse from(Level l, Long garageId) {
            return new LevelResponse(l.getId(), garageId, l.getName(), l.getFloorNumber(), l.getWidth(), l.getHeight());
        }
    }

    @Schema(description = "A space with its position on the level map and its current status")
    public record SpaceResponse(
            Long id,
            Long levelId,
            String code,
            int x,
            int y,
            int w,
            int h,
            SpaceStatus status,
            SpaceType type,
            @Schema(description = "When the space last changed status") Instant statusChangedAt) {

        public static SpaceResponse from(Space s) {
            return new SpaceResponse(s.getId(), s.getLevelId(), s.getCode(), s.getX(), s.getY(), s.getW(), s.getH(),
                    s.getStatus(), s.getType(), s.getStatusChangedAt());
        }
    }

    public record StatusCounts(long free, long occupied, long reserved, long total) {

        public static final StatusCounts EMPTY = of(0, 0, 0);

        public static StatusCounts of(long free, long occupied, long reserved) {
            return new StatusCounts(free, occupied, reserved, free + occupied + reserved);
        }

        StatusCounts plus(StatusCounts o) {
            return of(free + o.free, occupied + o.occupied, reserved + o.reserved);
        }
    }

    public record LevelSummary(Long levelId, String levelName, int floorNumber, StatusCounts counts) {
    }

    public record GarageSummaryResponse(Long garageId, List<LevelSummary> levels, StatusCounts totals) {
    }
}
