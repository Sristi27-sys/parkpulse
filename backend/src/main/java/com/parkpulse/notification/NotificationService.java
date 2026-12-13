package com.parkpulse.notification;

import com.parkpulse.push.PushService;
import com.parkpulse.push.PushService.PushMessage;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.lang.Nullable;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Stores a user's notifications and pushes each one to their open tabs over STOMP
 * ({@code /user/queue/notifications}) and, through Web Push, to every device where they turned push
 * alerts on. Both wait for the transaction to commit, so nobody hears about a change that was then
 * rolled back.
 */
@Service
public class NotificationService {

    /** Clients subscribe to {@code /user} + this; Spring routes it to the signed-in user's sessions. */
    public static final String QUEUE = "/queue/notifications";
    static final Duration KEEP_FOR = Duration.ofDays(7);

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final NotificationRepository notifications;
    private final SimpMessagingTemplate stomp;
    private final PushService webPush;
    private final Clock clock;

    public NotificationService(NotificationRepository notifications, SimpMessagingTemplate stomp,
            PushService webPush, Clock clock) {
        this.notifications = notifications;
        this.stomp = stomp;
        this.webPush = webPush;
        this.clock = clock;
    }

    @Transactional
    public NotificationResponse send(Long userId, NotificationKind kind, String title, String body,
            @Nullable Long reservationId) {
        Notification saved = notifications.save(
                new Notification(userId, kind, title, body, reservationId, clock.instant()));
        NotificationResponse response = NotificationResponse.from(saved);
        afterCommit(() -> {
            push(userId, response);
            webPush.send(userId, toPush(response));
        });
        return response;
    }

    @Transactional(readOnly = true)
    public List<NotificationResponse> latest(Long userId) {
        return notifications.findTop30ByUserIdOrderByCreatedAtDescIdDesc(userId).stream()
                .map(NotificationResponse::from)
                .toList();
    }

    @Transactional
    public int markAllRead(Long userId) {
        return notifications.markAllRead(userId, clock.instant());
    }

    /** Hourly: the inbox only keeps the last week. */
    @Scheduled(fixedDelayString = "PT1H", initialDelayString = "PT5M")
    @Transactional
    public void prune() {
        int removed = notifications.deleteCreatedBefore(clock.instant().minus(KEEP_FOR));
        if (removed > 0) {
            log.debug("Removed {} notifications older than {}", removed, KEEP_FOR);
        }
    }

    private void push(Long userId, NotificationResponse response) {
        try {
            stomp.convertAndSendToUser(userId.toString(), QUEUE, response);
        } catch (RuntimeException ex) {
            // The inbox still has it; the tab sees it on its next fetch.
            log.warn("Could not push notification {} to user {}: {}", response.id(), userId, ex.getMessage());
        }
    }

    /** "Ends soon" is urgent and stale after a few minutes; the rest can wait for an offline phone. */
    private static PushMessage toPush(NotificationResponse n) {
        boolean urgent = n.kind() == NotificationKind.EXPIRING;
        return new PushMessage(n.kind().name(), n.title(), n.body(), n.reservationId(), urgent,
                urgent ? Duration.ofMinutes(3) : Duration.ofHours(1));
    }

    private static void afterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                action.run();
            }
        });
    }
}
