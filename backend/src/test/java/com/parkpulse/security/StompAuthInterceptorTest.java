package com.parkpulse.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;

class StompAuthInterceptorTest {

    private final JwtDecoder decoder = mock(JwtDecoder.class);
    private final StompAuthInterceptor interceptor = new StompAuthInterceptor(decoder);
    private final MessageChannel channel = mock(MessageChannel.class);

    @Test
    void aValidTokenMakesTheSessionTheUsers() {
        when(decoder.decode("good")).thenReturn(new Jwt("good", Instant.now(), Instant.now().plusSeconds(60),
                Map.of("alg", "HS256"), Map.of("sub", "42")));
        StompHeaderAccessor accessor = connect("Bearer good");

        interceptor.preSend(message(accessor), channel);

        assertThat(accessor.getUser()).isNotNull();
        assertThat(accessor.getUser().getName()).isEqualTo("42");
    }

    @Test
    void aBadOrMissingTokenLeavesTheSessionAnonymous() {
        when(decoder.decode("expired")).thenThrow(new BadJwtException("expired"));
        StompHeaderAccessor bad = connect("Bearer expired");
        StompHeaderAccessor none = connect(null);

        interceptor.preSend(message(bad), channel);
        interceptor.preSend(message(none), channel);

        assertThat(bad.getUser()).isNull();
        assertThat(none.getUser()).isNull();
    }

    @Test
    void onlyPublicTopicsAndTheOwnQueueCanBeSubscribed() {
        assertThat(interceptor.preSend(message(subscribe("/topic/levels/1/spaces")), channel)).isNotNull();
        assertThat(interceptor.preSend(message(subscribe("/user/queue/notifications")), channel)).isNotNull();

        assertThatThrownBy(() -> interceptor.preSend(message(subscribe("/queue/notifications-userabc")), channel))
                .isInstanceOf(MessageDeliveryException.class);
        assertThatThrownBy(() -> interceptor.preSend(message(subscribe("/user/42/queue/notifications")), channel))
                .isInstanceOf(MessageDeliveryException.class);
    }

    @Test
    void clientsCannotSend() {
        StompHeaderAccessor send = StompHeaderAccessor.create(StompCommand.SEND);
        send.setDestination("/app/anything");
        send.setLeaveMutable(true);
        assertThatThrownBy(() -> interceptor.preSend(message(send), channel))
                .isInstanceOf(MessageDeliveryException.class);
    }

    private static StompHeaderAccessor connect(String authorization) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.CONNECT);
        if (authorization != null) {
            accessor.setNativeHeader("Authorization", authorization);
        }
        accessor.setLeaveMutable(true);
        return accessor;
    }

    private static StompHeaderAccessor subscribe(String destination) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setDestination(destination);
        accessor.setLeaveMutable(true);
        return accessor;
    }

    private static Message<byte[]> message(StompHeaderAccessor accessor) {
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }
}
