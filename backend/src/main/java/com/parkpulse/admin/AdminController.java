package com.parkpulse.admin;

import com.parkpulse.admin.AdminDtos.DemandPricingStatus;
import com.parkpulse.admin.AdminDtos.GarageStats;
import com.parkpulse.billing.DemandPricing;
import com.parkpulse.admin.AdminDtos.MonthTakings;
import com.parkpulse.admin.AdminDtos.RateUpdate;
import com.parkpulse.billing.RateRepository.Rate;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Admin only: SecurityConfig requires the ADMIN role for everything under /api/admin. */
@RestController
@RequestMapping("/api/admin")
@Tag(name = "Admin", description = "Garage stats, takings and rates; needs an ADMIN token")
@SecurityRequirement(name = "bearer")
public class AdminController {

    private final AdminService admin;

    public AdminController(AdminService admin) {
        this.admin = admin;
    }

    @GetMapping("/garages/{id}/stats")
    @Operation(summary = "Today's bookings, holds and takings for a garage")
    public GarageStats stats(@PathVariable Long id) {
        return admin.stats(id);
    }

    @GetMapping("/garages/{id}/takings")
    @Operation(summary = "A month's takings for a garage, day by day (this month by default)")
    public MonthTakings takings(@PathVariable Long id,
            @Parameter(description = "Month as YYYY-MM, garage local time", example = "2026-12")
            @RequestParam(required = false) String month) {
        return admin.takings(id, month);
    }

    @GetMapping("/garages/{id}/demand-pricing")
    @Operation(summary = "Demand pricing: the quiet, busy and full tiers, and the tier right now")
    public DemandPricingStatus demandPricing(@PathVariable Long id) {
        return admin.demandPricing(id);
    }

    @PutMapping("/garages/{id}/demand-pricing")
    @Operation(summary = "Change demand pricing; applies to new bookings")
    public DemandPricingStatus updateDemandPricing(@PathVariable Long id, @RequestBody DemandPricing rule) {
        return admin.updateDemandPricing(id, rule);
    }

    @PutMapping("/garages/{id}/rates")
    @Operation(summary = "Set hourly rates (paise, GST included); applies to new bookings")
    public List<Rate> updateRates(@PathVariable Long id, @RequestBody List<@Valid RateUpdate> rates) {
        return admin.updateRates(id, rates);
    }
}
