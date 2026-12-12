package com.parkpulse.account;

import com.parkpulse.account.AuthDtos.AuthResponse;
import com.parkpulse.account.AuthDtos.LoginRequest;
import com.parkpulse.account.AuthDtos.RegisterRequest;
import com.parkpulse.account.AuthDtos.UserResponse;
import com.parkpulse.common.ConflictException;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.common.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    /** BCrypt reads at most 72 bytes; a longer password would be silently cut short. */
    static final int MAX_PASSWORD_BYTES = 72;

    /**
     * Checked against when the email is unknown, so a wrong email takes as long as a wrong password
     * and response times do not reveal which emails have accounts.
     */
    private final String dummyHash;

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokens;
    private final Clock clock;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokens, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.clock = clock;
        this.dummyHash = passwordEncoder.encode("not-a-real-password");
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String email = AuthDtos.normaliseEmail(request.email());
        checkPasswordLength(request.password());
        if (users.existsByEmail(email)) {
            throw new ConflictException("An account with this email already exists. Sign in instead.");
        }
        AppUser user = users.save(new AppUser(
                email, request.displayName().strip(), passwordEncoder.encode(request.password()),
                UserRole.USER, clock.instant()));
        return tokens.issue(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        AppUser user = users.findByEmail(AuthDtos.normaliseEmail(request.email())).orElse(null);
        String hash = user == null ? dummyHash : user.getPasswordHash();
        boolean matches = request.password().getBytes(StandardCharsets.UTF_8).length <= MAX_PASSWORD_BYTES
                && passwordEncoder.matches(request.password(), hash);
        if (user == null || !matches) {
            throw new BadCredentialsException("Email or password is incorrect.");
        }
        return tokens.issue(user);
    }

    @Transactional(readOnly = true)
    public UserResponse me(Long userId) {
        return users.findById(userId)
                .map(UserResponse::from)
                .orElseThrow(() -> new NotFoundException("User", userId));
    }

    static void checkPasswordLength(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw new FieldValidationException("password", "is too long (at most 72 bytes)");
        }
    }
}
