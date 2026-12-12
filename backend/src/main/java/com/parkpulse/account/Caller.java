package com.parkpulse.account;

import java.util.Collection;
import org.springframework.lang.Nullable;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Who is making a request, read from the access token. Controllers take
 * {@code @AuthenticationPrincipal Jwt}, which is null for a guest.
 */
public record Caller(Long userId, String displayName, boolean admin) {

    /** The signed-in caller, or null for a guest. */
    @Nullable
    public static Caller from(@Nullable Jwt jwt) {
        if (jwt == null) {
            return null;
        }
        Collection<String> roles = jwt.getClaimAsStringList(TokenService.ROLES_CLAIM);
        boolean admin = roles != null && roles.contains(UserRole.ADMIN.name());
        return new Caller(Long.valueOf(jwt.getSubject()), jwt.getClaimAsString("name"), admin);
    }
}
