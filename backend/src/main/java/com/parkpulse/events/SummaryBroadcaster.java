package com.parkpulse.events;

import com.parkpulse.garage.GarageService;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Throttles {@code /topic/garages/{id}/summary}: however many spaces change, each garage's summary
 * is recomputed and pushed at most once per second.
 */
@Component
public class SummaryBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(SummaryBroadcaster.class);

    private final Set<Long> changedGarages = ConcurrentHashMap.newKeySet();
    private final GarageService garages;
    private final SimpMessagingTemplate stomp;

    public SummaryBroadcaster(GarageService garages, SimpMessagingTemplate stomp) {
        this.garages = garages;
        this.stomp = stomp;
    }

    public void markChanged(Long garageId) {
        changedGarages.add(garageId);
    }

    @Scheduled(fixedRate = 1000)
    public void flush() {
        List<Long> due = new ArrayList<>(changedGarages);
        changedGarages.removeAll(due);
        for (Long garageId : due) {
            try {
                stomp.convertAndSend(StompSpaceEventRelay.summaryTopic(garageId), garages.summary(garageId));
            } catch (RuntimeException ex) {
                log.warn("Could not broadcast summary for garage {}", garageId, ex);
            }
        }
    }
}
