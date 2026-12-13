package com.parkpulse.monitoring;

import io.micrometer.tracing.Span;
import io.micrometer.tracing.Tracer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.MethodParameter;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/**
 * Puts the request's trace id where people can quote it: an {@code X-Trace-Id} header on every
 * response, and a {@code traceId} in error bodies. Support can then find the request's spans and
 * logs (log lines carry the same id).
 */
public final class TraceIds {

    public static final String HEADER = "X-Trace-Id";

    private TraceIds() {
    }

    @Nullable
    static String current(ObjectProvider<Tracer> tracer) {
        Tracer t = tracer.getIfAvailable();
        Span span = t == null ? null : t.currentSpan();
        return span == null ? null : span.context().traceId();
    }

    /** Runs inside the server observation (which starts the span), so the id is already set. */
    @Component
    @Order(Ordered.HIGHEST_PRECEDENCE + 10)
    public static class HeaderFilter extends OncePerRequestFilter {

        private final ObjectProvider<Tracer> tracer;

        public HeaderFilter(ObjectProvider<Tracer> tracer) {
            this.tracer = tracer;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            String id = current(tracer);
            if (id != null) {
                response.setHeader(HEADER, id);
            }
            chain.doFilter(request, response);
        }
    }

    @RestControllerAdvice
    public static class ProblemAdvice implements ResponseBodyAdvice<Object> {

        private final ObjectProvider<Tracer> tracer;

        public ProblemAdvice(ObjectProvider<Tracer> tracer) {
            this.tracer = tracer;
        }

        @Override
        public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
            return true;
        }

        @Override
        public Object beforeBodyWrite(@Nullable Object body, MethodParameter returnType, MediaType contentType,
                Class<? extends HttpMessageConverter<?>> converterType, ServerHttpRequest request,
                ServerHttpResponse response) {
            if (body instanceof ProblemDetail problem) {
                String id = current(tracer);
                if (id != null) {
                    problem.setProperty("traceId", id);
                }
            }
            return body;
        }
    }
}
