package com.parkpulse.security;

import java.security.Principal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Component;

/**
 * Guards the STOMP channel. A CONNECT may carry {@code Authorization: Bearer <token>}; a valid token
 * makes the session that user's, so {@code /user/queue/notifications} reaches them. A missing or bad
 * token just leaves the session anonymous: the public map topics still work. Clients may only
 * subscribe to the public topics and their own queue, and may not send.
 */
@Component
public class StompAuthInterceptor implements ChannelInterceptor {

    public static final String USER_QUEUE = "/user/queue/notifications";
    private static final String BEARER = "Bearer ";
    private static final Logger log = LoggerFactory.getLogger(StompAuthInterceptor.class);

    private final JwtDecoder jwtDecoder;

    public StompAuthInterceptor(JwtDecoder jwtDecoder) {
        this.jwtDecoder = jwtDecoder;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }
        switch (accessor.getCommand()) {
            case CONNECT, STOMP -> authenticate(accessor);
            case SUBSCRIBE -> checkDestination(accessor.getDestination());
            case SEND -> throw new MessageDeliveryException("Clients cannot send messages");
            default -> {
                // UNSUBSCRIBE, DISCONNECT, ACK...: nothing to check
            }
        }
        return message;
    }

    private void authenticate(StompHeaderAccessor accessor) {
        String header = accessor.getFirstNativeHeader("Authorization");
        if (header == null || !header.startsWith(BEARER)) {
            return;
        }
        try {
            Jwt jwt = jwtDecoder.decode(header.substring(BEARER.length()));
            accessor.setUser(new StompUser(jwt.getSubject()));
        } catch (JwtException ex) {
            log.debug("Ignoring a STOMP CONNECT token: {}", ex.getMessage());
        }
    }

    private static void checkDestination(String destination) {
        boolean allowed = destination != null
                && (destination.startsWith("/topic/") || destination.equals(USER_QUEUE));
        if (!allowed) {
            throw new MessageDeliveryException("Cannot subscribe to " + destination);
        }
    }

    /** The session's user; its name is the user id, which convertAndSendToUser addresses. */
    record StompUser(String userId) implements Principal {

        @Override
        public String getName() {
            return userId;
        }
    }
}
