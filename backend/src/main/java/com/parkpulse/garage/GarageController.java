package com.parkpulse.garage;

import com.parkpulse.billing.RateRepository;
import com.parkpulse.billing.RateRepository.Rate;
import com.parkpulse.garage.GarageDtos.GarageResponse;
import com.parkpulse.garage.GarageDtos.GarageSummaryResponse;
import com.parkpulse.garage.GarageDtos.LevelResponse;
import com.parkpulse.garage.GarageDtos.SpaceResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@Tag(name = "Garages", description = "Garages, levels and the live status of every space")
public class GarageController {

    private final GarageService garageService;
    private final RateRepository rates;

    public GarageController(GarageService garageService, RateRepository rates) {
        this.garageService = garageService;
        this.rates = rates;
    }

    @GetMapping("/garages/{id}/rates")
    @Operation(summary = "Hourly rates by kind of space, in paise, GST included")
    public List<Rate> rates(@PathVariable Long id) {
        return rates.forGarage(id);
    }

    @GetMapping("/garages")
    @Operation(summary = "List garages")
    public List<GarageResponse> garages() {
        return garageService.listGarages();
    }

    @GetMapping("/garages/{id}/levels")
    @Operation(summary = "Levels of a garage, with map dimensions")
    public List<LevelResponse> levels(@PathVariable Long id) {
        return garageService.levelsOf(id);
    }

    @GetMapping("/levels/{id}/spaces")
    @Operation(summary = "Spaces on a level, with position and current status")
    public List<SpaceResponse> spaces(@PathVariable Long id) {
        return garageService.spacesOn(id);
    }

    @GetMapping("/garages/{id}/summary")
    @Operation(summary = "Free / occupied / reserved counts per level and in total")
    public GarageSummaryResponse summary(@PathVariable Long id) {
        return garageService.summary(id);
    }
}
