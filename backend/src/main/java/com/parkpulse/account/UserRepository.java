package com.parkpulse.account;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<AppUser, Long> {

    /** {@code email} must already be lower-case (see {@link AuthDtos#normaliseEmail}). */
    Optional<AppUser> findByEmail(String email);

    boolean existsByEmail(String email);
}
