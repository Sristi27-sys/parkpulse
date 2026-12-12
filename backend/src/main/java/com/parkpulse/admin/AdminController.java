package com.parkpulse.admin;

import com.parkpulse.admin.AdminDtos.GarageStats;
import com.parkpulse.admin.AdminDtos.RateUpdate;
import com.parkpulse.billing.RateRepository.Rate;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Admin only: SecurityConfig requires the ADMIN role for everything under /api/admin. */
@RestController
@RequestMapping("/api/admin")
@Tag(name = "Admin", description = "Garage stats and rates; needs an ADMIN token")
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

    @PutMapping("/garages/{id}/rates")
    @Operation(summary = "Set hourly rates (paise, GST included); applies to new bookings")
    public List<Rate> updateRates(@PathVariable Long id, @RequestBody List<@Valid RateUpdate> rates) {
        return admin.updateRates(id, rates);
    }
}
