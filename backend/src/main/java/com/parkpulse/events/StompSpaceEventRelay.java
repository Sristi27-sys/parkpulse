package com.parkpulse.events;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

/** Sends a space change to its level topic and marks the garage summary for the next broadcast. */
@Component
public class StompSpaceEventRelay {

    private final SimpMessagingTemplate stomp;
    private final SummaryBroadcaster summaries;

    public StompSpaceEventRelay(SimpMessagingTemplate stomp, SummaryBroadcaster summaries) {
        this.stomp = stomp;
        this.summaries = summaries;
    }

    public void relay(SpaceEvent event) {
        stomp.convertAndSend(levelTopic(event.levelId()), event.toUpdate());
        summaries.markChanged(event.garageId());
    }

    public static String levelTopic(Long levelId) {
        return "/topic/levels/" + levelId + "/spaces";
    }

    public static String summaryTopic(Long garageId) {
        return "/topic/garages/" + garageId + "/summary";
    }
}
