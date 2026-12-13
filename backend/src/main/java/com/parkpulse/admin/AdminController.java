package com.parkpulse.admin;

import com.parkpulse.account.Caller;
import com.parkpulse.admin.AdminDtos.DemandPricingStatus;
import com.parkpulse.admin.AdminDtos.GarageStats;
import com.parkpulse.billing.DemandPricing;
import com.parkpulse.admin.AdminDtos.MonthTakings;
import com.parkpulse.admin.AdminDtos.RateUpdate;
import com.parkpulse.analytics.AnalyticsService;
import com.parkpulse.analytics.BusyHoursResponse;
import com.parkpulse.billing.RateRepository.Rate;
import com.parkpulse.common.FieldValidationException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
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
    private final AnalyticsService analytics;
    private final AdminActivityLog activity;

    public AdminController(AdminService admin, AnalyticsService analytics, AdminActivityLog activity) {
        this.admin = admin;
        this.analytics = analytics;
        this.activity = activity;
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

    @GetMapping(value = "/garages/{id}/takings.csv", produces = "text/csv")
    @Operation(summary = "A month's paid bookings as CSV, for the accounts (no driver details)")
    public ResponseEntity<byte[]> takingsCsv(@PathVariable Long id,
            @Parameter(description = "Month as YYYY-MM, garage local time", example = "2026-12")
            @RequestParam(required = false) String month) {
        AdminService.TakingsCsv csv = admin.takingsCsv(id, month);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(csv.filename()).build().toString())
                .body(csv.body().getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping("/garages/{id}/busy-hours")
    @Operation(summary = "Average occupancy by day of the week and hour over the past 1-8 weeks")
    public BusyHoursResponse busyHours(@PathVariable Long id,
            @RequestParam(defaultValue = "4") int weeks) {
        if (weeks < 1 || weeks > 8) {
            throw new FieldValidationException("weeks", "must be between 1 and 8");
        }
        return analytics.busyHours(id, weeks);
    }

    @GetMapping("/activity")
    @Operation(summary = "What admins changed (rates, demand pricing, simulator), newest first")
    public List<AdminActivityLog.Entry> activity(@RequestParam(defaultValue = "50") int limit) {
        if (limit < 1 || limit > 200) {
            throw new FieldValidationException("limit", "must be between 1 and 200");
        }
        return activity.recent(limit);
    }

    @GetMapping("/garages/{id}/demand-pricing")
    @Operation(summary = "Demand pricing: the quiet, busy and full tiers, and the tier right now")
    public DemandPricingStatus demandPricing(@PathVariable Long id) {
        return admin.demandPricing(id);
    }

    @PutMapping("/garages/{id}/demand-pricing")
    @Operation(summary = "Change demand pricing; applies to new bookings")
    public DemandPricingStatus updateDemandPricing(@PathVariable Long id, @RequestBody DemandPricing rule,
            @AuthenticationPrincipal Jwt jwt) {
        return admin.updateDemandPricing(id, rule, Caller.from(jwt));
    }

    @PutMapping("/garages/{id}/rates")
    @Operation(summary = "Set hourly rates (paise, GST included); applies to new bookings")
    public List<Rate> updateRates(@PathVariable Long id, @RequestBody List<@Valid RateUpdate> rates,
            @AuthenticationPrincipal Jwt jwt) {
        return admin.updateRates(id, rates, Caller.from(jwt));
    }
}
