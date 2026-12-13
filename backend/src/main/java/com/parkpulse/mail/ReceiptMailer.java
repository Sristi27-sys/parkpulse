package com.parkpulse.mail;

import com.parkpulse.account.Caller;
import com.parkpulse.account.UserRepository;
import com.parkpulse.config.AppProperties;
import com.parkpulse.garage.SpaceType;
import com.parkpulse.pass.MonthlyPass;
import com.parkpulse.reservation.ReservationDtos.Receipt;
import com.parkpulse.reservation.ReservationService;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.Nullable;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

/**
 * Emails a plain-text receipt to a signed-in driver after a booking or a monthly pass is paid.
 *
 * <p>Off unless an SMTP server is configured ({@code SPRING_MAIL_HOST}, and usually
 * {@code SPRING_MAIL_USERNAME} / {@code SPRING_MAIL_PASSWORD}) and {@code MAIL_FROM} is set. Guests
 * have no email address, so they keep the on-screen receipt only. Sending happens on a background
 * thread after the payment has committed, so a slow or failing mail server never delays or undoes
 * a payment.
 */
@Component
public class ReceiptMailer implements DisposableBean {

    private static final Logger log = LoggerFactory.getLogger(ReceiptMailer.class);

    private final JavaMailSender sender;
    private final String from;
    private final ReservationService reservations;
    private final UserRepository users;
    private final DateTimeFormatter when;
    private final ExecutorService outbox = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "receipt-mail");
        thread.setDaemon(true);
        return thread;
    });

    public ReceiptMailer(ObjectProvider<JavaMailSender> sender, @Value("${app.mail.from:}") String from,
            ReservationService reservations, UserRepository users, AppProperties properties) {
        this.sender = sender.getIfAvailable();
        this.from = from == null ? "" : from.strip();
        this.reservations = reservations;
        this.users = users;
        this.when = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.ENGLISH).withZone(properties.timezone());
        if (!enabled()) {
            log.info("Email receipts are off: set SPRING_MAIL_HOST and MAIL_FROM to send them");
        }
    }

    public boolean enabled() {
        return sender != null && !from.isEmpty();
    }

    /** After a booking is paid: emails its receipt to the signed-in driver. */
    public void bookingPaid(Long reservationId, @Nullable Caller caller) {
        if (!enabled() || caller == null) {
            return;
        }
        outbox.execute(() -> send(caller.userId(), () -> bookingReceipt(reservations.receipt(reservationId, caller))));
    }

    /** After a monthly pass is bought: emails its receipt to the buyer. */
    public void passBought(MonthlyPass pass, long userId) {
        if (!enabled()) {
            return;
        }
        outbox.execute(() -> send(userId, () -> passReceipt(pass)));
    }

    private void send(Long userId, Supplier<Mail> compose) {
        try {
            users.findById(userId).ifPresent(user -> {
                Mail mail = compose.get();
                SimpleMailMessage message = new SimpleMailMessage();
                message.setFrom(from);
                message.setTo(user.getEmail());
                message.setSubject(mail.subject());
                message.setText("Hi " + user.getDisplayName() + ",\n\n" + mail.body());
                sender.send(message);
                log.debug("Emailed \"{}\" to user {}", mail.subject(), userId);
            });
        } catch (RuntimeException ex) {
            // The receipt is still on the receipts page; never fail or retry a payment over email.
            log.warn("Could not email a receipt to user {}: {}", userId, ex.getMessage());
        }
    }

    record Mail(String subject, String body) {
    }

    Mail bookingReceipt(Receipt r) {
        String body = """
                Thanks for parking with ParkPulse. Here is your receipt.

                Receipt        %s
                Paid           %s by %s
                Garage         %s, %s
                Space          %s (%s)
                Car            %s
                From           %s
                To             %s (%d min)

                Total          %s
                incl. GST %d%%  %s

                This was a simulated checkout: no money moved.
                """.formatted(r.receiptNumber(), when.format(r.paidAt()), method(r.method().name()),
                r.garageName(), r.garageCity(), r.spaceCode(), r.spaceType() == SpaceType.EV ? "EV charging" : "standard",
                r.plate(), when.format(r.startsAt()), when.format(r.expiresAt()), r.minutes(),
                rupees(r.totalPaise()), r.gstPercent(), rupees(r.gstPaise()));
        return new Mail("ParkPulse receipt " + r.receiptNumber(), body);
    }

    Mail passReceipt(MonthlyPass pass) {
        String body = """
                Your monthly pass is ready. Bookings of this car at this garage in that month cost
                nothing; book as usual and the pass is applied.

                Pass           %s
                Garage         %s
                Car            %s
                Month          %s
                Paid           %s by %s
                Total          %s

                This was a simulated checkout: no money moved.
                """.formatted(pass.passNumber(), pass.garageName(), pass.plate(), pass.month(),
                when.format(pass.paidAt()), method(pass.paymentMethod().name()), rupees(pass.pricePaise()));
        return new Mail("ParkPulse monthly pass " + pass.passNumber(), body);
    }

    private static String method(String name) {
        return switch (name) {
            case "UPI" -> "UPI";
            case "CARD" -> "card";
            case "WALLET" -> "wallet";
            case "PASS" -> "monthly pass";
            default -> name.toLowerCase(Locale.ROOT);
        };
    }

    /** 12345 paise → "₹123.45". */
    static String rupees(int paise) {
        return String.format(Locale.ENGLISH, "₹%d.%02d", paise / 100, paise % 100);
    }

    @Override
    public void destroy() {
        outbox.shutdown();
    }
}
