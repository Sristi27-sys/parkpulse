package com.parkpulse.events;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.kafka.config.TopicBuilder;

@Configuration
@Profile("kafka")
public class KafkaTopics {

    public static final String SPACE_EVENTS = "space-events";

    @Bean
    NewTopic spaceEventsTopic() {
        return TopicBuilder.name(SPACE_EVENTS).partitions(3).replicas(1).build();
    }
}
