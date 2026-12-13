package com.parkpulse.monitoring;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

/**
 * HTTP Basic sign-in for a metrics scraper: user {@code metrics} with the METRICS_PASSWORD. With no
 * password set, nobody signs in this way and only an admin token can read the metrics.
 */
public class MetricsAccess implements AuthenticationProvider {

    public static final String USER = "metrics";

    private final byte[] password;

    public MetricsAccess(String password) {
        this.password = password.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    public Authentication authenticate(Authentication authentication) {
        byte[] given = String.valueOf(authentication.getCredentials()).getBytes(StandardCharsets.UTF_8);
        boolean ok = password.length > 0 && USER.equals(authentication.getName())
                && MessageDigest.isEqual(password, given);
        if (!ok) {
            throw new BadCredentialsException("Bad metrics credentials");
        }
        return UsernamePasswordAuthenticationToken.authenticated(USER, null,
                List.of(new SimpleGrantedAuthority("ROLE_METRICS")));
    }

    @Override
    public boolean supports(Class<?> authentication) {
        return UsernamePasswordAuthenticationToken.class.isAssignableFrom(authentication);
    }
}
