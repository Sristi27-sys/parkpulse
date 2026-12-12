package com.parkpulse.account;

import com.parkpulse.config.AppProperties;
import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Makes sure the admin account from {@code ADMIN_EMAIL} / {@code ADMIN_PASSWORD} exists, has the
 * ADMIN role and uses the current password, so changing the variable on the host resets it.
 */
@Component
public class AdminAccountInitializer {

    private static final Logger log = LoggerFactory.getLogger(AdminAccountInitializer.class);

    private final AppProperties properties;
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;

    public AdminAccountInitializer(
            AppProperties properties, UserRepository users, PasswordEncoder passwordEncoder, Clock clock) {
        this.properties = properties;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.clock = clock;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void ensureAdmin() {
        String password = properties.security().adminPassword();
        if (password.isBlank()) {
            log.info("ADMIN_PASSWORD is not set: no admin account, so the simulator cannot be changed live");
            return;
        }
        AuthService.checkPasswordLength(password);
        String email = AuthDtos.normaliseEmail(properties.security().adminEmail());
        AppUser admin = users.findByEmail(email).orElse(null);
        if (admin == null) {
            users.save(new AppUser(email, "Admin", passwordEncoder.encode(password), UserRole.ADMIN, clock.instant()));
            log.info("Created the admin account {}", email);
            return;
        }
        admin.changeRole(UserRole.ADMIN);
        if (!passwordEncoder.matches(password, admin.getPasswordHash())) {
            admin.changePassword(passwordEncoder.encode(password));
            log.info("Updated the admin password for {}", email);
        }
    }
}
