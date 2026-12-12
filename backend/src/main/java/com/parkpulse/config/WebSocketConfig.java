package com.parkpulse.config;

import org.springframework.context.annotation.Configuration;
import com.parkpulse.security.StompAuthInterceptor;
import org.springframework.context.annotation.Lazy;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * STOMP over a native WebSocket at {@code /ws} (no SockJS). Clients subscribe to
 * {@code /topic/levels/{levelId}/spaces} and {@code /topic/garages/{id}/summary}; a client that
 * connected with a bearer token can also subscribe to {@code /user/queue/notifications}.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final long HEARTBEAT_MS = 10_000;

    private final AppProperties properties;
    private final TaskScheduler brokerScheduler;
    private final StompAuthInterceptor authInterceptor;

    public WebSocketConfig(AppProperties properties, @Lazy TaskScheduler messageBrokerTaskScheduler,
            StompAuthInterceptor authInterceptor) {
        this.properties = properties;
        this.brokerScheduler = messageBrokerTaskScheduler;
        this.authInterceptor = authInterceptor;
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(authInterceptor);
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws")
                .setAllowedOrigins(properties.cors().allowedOrigins().toArray(String[]::new));
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic", "/queue")
                .setHeartbeatValue(new long[] {HEARTBEAT_MS, HEARTBEAT_MS})
                .setTaskScheduler(brokerScheduler);
        registry.setApplicationDestinationPrefixes("/app");
    }
}
