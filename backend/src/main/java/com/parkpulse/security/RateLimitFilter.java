package com.parkpulse.security;

import com.parkpulse.config.AppProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.lang.Nullable;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Limits writes per client address: sign-in and sign-up tightly (password guessing), every other
 * POST / PUT / PATCH / DELETE under {@code /api} more loosely. Reads are never limited, so the live
 * map keeps working for everyone.
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Set<String> WRITE_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");
    private static final Set<String> AUTH_PATHS = Set.of("/api/auth/login", "/api/auth/register");

    private final RateLimiter limiter;
    private final AppProperties.RateLimit settings;
    private final ProblemResponses problems;

    public RateLimitFilter(RateLimiter limiter, AppProperties.RateLimit settings, ProblemResponses problems) {
        this.limiter = limiter;
        this.settings = settings;
        this.problems = problems;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !settings.enabled() || rule(request) == null;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String rule = rule(request);
        int limit = "auth".equals(rule) ? settings.authPerMinute() : settings.writesPerMinute();
        // With server.forward-headers-strategy=native, this is the client address behind the proxy.
        RateLimiter.Decision decision = limiter.tryAcquire(rule + ':' + request.getRemoteAddr(), limit);
        if (!decision.allowed()) {
            problems.tooManyRequests(request, response, decision.retryAfterSeconds());
            return;
        }
        chain.doFilter(request, response);
    }

    @Nullable
    private static String rule(HttpServletRequest request) {
        String path = request.getRequestURI();
        if (!WRITE_METHODS.contains(request.getMethod()) || !path.startsWith("/api/")) {
            return null;
        }
        return AUTH_PATHS.contains(path) ? "auth" : "write";
    }
}
