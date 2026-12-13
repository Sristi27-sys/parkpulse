package com.parkpulse.reservation;

import com.parkpulse.pass.PassService;
import com.parkpulse.monitoring.ParkPulseMetrics;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.parkpulse.billing.PaymentMethod;
import com.parkpulse.billing.PaymentStatus;
import com.parkpulse.billing.RateRepository;
import com.parkpulse.common.ConflictException;
import com.parkpulse.common.ForbiddenException;
import com.parkpulse.common.FieldValidationException;
import com.parkpulse.config.AppProperties;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.garage.Level;
import com.parkpulse.garage.OccupancyEventType;
import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.garage.SpaceStatusRecorder;
import com.parkpulse.garage.SpaceType;
import com.parkpulse.billing.DemandPricing;
import com.parkpulse.billing.DemandPricingService;
import com.parkpulse.billing.DemandPricingService.Demand;
import com.parkpulse.reservation.ReservationDtos.CreateReservationRequest;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import com.parkpulse.support.TestData;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ReservationServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-12T09:30:00Z");

    private final ReservationRepository reservations = mock(ReservationRepository.class);
    private final SpaceRepository spaces = mock(SpaceRepository.class);
    private final SpaceStatusRecorder recorder = mock(SpaceStatusRecorder.class);
    private final RateRepository rates = mock(RateRepository.class);
    private final DemandPricingService demand = mock(DemandPricingService.class);
    private final PassService passes = mock(PassService.class);
    private final ReservationService service =
            new ReservationService(reservations, spaces, recorder, rates, demand,
                    new ParkPulseMetrics(new SimpleMeterRegistry()), passes, Clock.fixed(NOW, ZoneOffset.UTC),
                    new AppProperties(null, null, null, null, null));

    @BeforeEach
    void recorderAppliesTheStatus() {
        when(rates.paisePerHour(any(), any())).thenReturn(Optional.of(4000));
        when(demand.demandAt(any(), any())).thenReturn(new Demand(50, DemandPricing.Adjustment.NONE));
        doAnswer(inv -> {
            Space space = inv.getArgument(0);
            space.changeStatus(inv.getArgument(1), inv.getArgument(2));
            return null;
        }).when(recorder).change(any(), any(), any(), any());
        when(reservations.saveAndFlush(any())).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            ReflectionTestUtils.setField(r, "id", 100L);
            return r;
        });
    }

    @Test
    void reservingAFreeSpaceHoldsItForTheRequestedMinutes() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.FREE);
        when(spaces.findById(7L)).thenReturn(Optional.of(space));

        ReservationResponse created = service.reserve(new CreateReservationRequest(7L, " Asha ", "up16 ab-1234", 30));

        assertThat(space.getStatus()).isEqualTo(SpaceStatus.RESERVED);
        verify(recorder).change(eq(space), eq(SpaceStatus.RESERVED), eq(NOW), isNull());
        assertThat(created.status()).isEqualTo(ReservationStatus.ACTIVE);
        assertThat(created.startsAt()).isEqualTo(NOW);
        assertThat(created.expiresAt()).isEqualTo(NOW.plusSeconds(30 * 60));
        assertThat(created.driverName()).isEqualTo("Asha");
        assertThat(created.plate()).isEqualTo("UP16AB1234");
        assertThat(created.spaceCode()).isEqualTo("L1-A07");
    }

    @Test
    void anOccupiedOrReservedSpaceCannotBeReserved() {
        when(spaces.findById(7L)).thenReturn(Optional.of(TestData.space(7L, "L1-A07", SpaceStatus.OCCUPIED)));
        when(spaces.findById(8L)).thenReturn(Optional.of(TestData.space(8L, "L1-A08", SpaceStatus.RESERVED)));

        assertThatThrownBy(() -> service.reserve(new CreateReservationRequest(7L, "Asha", "UP16AB1234", 30)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("L1-A07 is OCCUPIED");
        assertThatThrownBy(() -> service.reserve(new CreateReservationRequest(8L, "Asha", "UP16AB1234", 30)))
                .isInstanceOf(ConflictException.class);
        verify(recorder, never()).change(any(), any(), any(), any());
        verify(reservations, never()).save(any());
    }

    @Test
    void reservingAnUnknownSpaceIsNotFound() {
        when(spaces.findById(999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.reserve(new CreateReservationRequest(999L, "Asha", "UP16AB1234", 30)))
                .isInstanceOf(NotFoundException.class);
        verifyNoInteractions(recorder);
    }

    @Test
    void cancellingFreesTheSpace() {
        Reservation reservation = activeReservation(SpaceStatus.RESERVED, NOW.plusSeconds(600));

        service.cancel(100L);

        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.CANCELLED);
        assertThat(reservation.getSpace().getStatus()).isEqualTo(SpaceStatus.FREE);
    }

    @Test
    void onlyActiveReservationsCanBeCancelled() {
        Reservation reservation = activeReservation(SpaceStatus.RESERVED, NOW.plusSeconds(600));
        reservation.cancel();

        assertThatThrownBy(() -> service.cancel(100L))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already CANCELLED");
    }

    @Test
    void expiringADueReservationFreesTheSpace() {
        Reservation reservation = activeReservation(SpaceStatus.RESERVED, NOW.minusSeconds(1));

        service.expire(100L, NOW);

        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.EXPIRED);
        assertThat(reservation.getSpace().getStatus()).isEqualTo(SpaceStatus.FREE);
    }

    @Test
    void aReservationIsNotExpiredBeforeItsTime() {
        Reservation reservation = activeReservation(SpaceStatus.RESERVED, NOW.plusSeconds(60));

        service.expire(100L, NOW);

        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.ACTIVE);
        verify(recorder, never()).change(any(), any(), any(), any());
    }

    @Test
    void whenTheReservedCarArrivesTheReservationIsFulfilled() {
        Reservation reservation = activeReservation(SpaceStatus.RESERVED, NOW.plusSeconds(600));

        service.fulfil(100L, NOW);

        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.FULFILLED);
        assertThat(reservation.getSpace().getStatus()).isEqualTo(SpaceStatus.OCCUPIED);
        verify(recorder).change(reservation.getSpace(), SpaceStatus.OCCUPIED, NOW, OccupancyEventType.ARRIVED);
    }

    private Reservation activeReservation(SpaceStatus spaceStatus, Instant expiresAt) {
        Space space = TestData.space(7L, "L1-A07", spaceStatus);
        Reservation reservation = new Reservation(space, "Asha", "UP16AB1234", NOW.minusSeconds(900), expiresAt);
        ReflectionTestUtils.setField(reservation, "id", 100L);
        when(reservations.findById(100L)).thenReturn(Optional.of(reservation));
        return reservation;
    }

    // ---- booking ahead -------------------------------------------------------------------------

    @Test
    void aLaterSlotIsScheduledWithoutHoldingTheSpace() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.OCCUPIED);
        when(spaces.findById(7L)).thenReturn(Optional.of(space));
        Instant at = NOW.plus(Duration.ofHours(3));

        ReservationResponse created = service.reserve(new CreateReservationRequest(7L, "Asha", "UP16AB1234", 60, at));

        assertThat(created.status()).isEqualTo(ReservationStatus.SCHEDULED);
        assertThat(created.startsAt()).isEqualTo(at);
        assertThat(created.expiresAt()).isEqualTo(at.plus(Duration.ofHours(1)));
        assertThat(space.getStatus()).isEqualTo(SpaceStatus.OCCUPIED);
        verifyNoInteractions(recorder);
    }

    @Test
    void aSlotStartingWithinTheHoldLeadIsHeldRightAway() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.FREE);
        when(spaces.findById(7L)).thenReturn(Optional.of(space));

        ReservationResponse created = service.reserve(
                new CreateReservationRequest(7L, "Asha", "UP16AB1234", 30, NOW.plus(Duration.ofMinutes(5))));

        assertThat(created.status()).isEqualTo(ReservationStatus.ACTIVE);
        assertThat(space.getStatus()).isEqualTo(SpaceStatus.RESERVED);
    }

    @Test
    void anOverlappingSlotIsRefusedWithTheSlotInTheWay() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.FREE);
        when(spaces.findById(7L)).thenReturn(Optional.of(space));
        Reservation existing = new Reservation(space, "Ravi", "DL01AA0001", NOW.plus(Duration.ofHours(2)),
                NOW.plus(Duration.ofHours(3)), null, ReservationStatus.SCHEDULED);
        when(reservations.findLiveOverlapping(eq(7L), any(), any(), any())).thenReturn(List.of(existing));

        // 09:30Z is 15:00 in Asia/Kolkata, so the clash runs 17:00-18:00 garage time.
        assertThatThrownBy(() -> service.reserve(new CreateReservationRequest(
                        7L, "Asha", "UP16AB1234", 90, NOW.plus(Duration.ofMinutes(90)))))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Space L1-A07 is already booked from 12 Dec 17:00 to 12 Dec 18:00. "
                        + "Pick another time or space.");
        verify(reservations, never()).saveAndFlush(any());
    }

    @Test
    void refusesASlotTooFarAheadOrInThePast() {
        when(spaces.findById(7L)).thenReturn(Optional.of(TestData.space(7L, "L1-A07", SpaceStatus.FREE)));

        assertThatThrownBy(() -> service.reserve(new CreateReservationRequest(
                        7L, "Asha", "UP16AB1234", 30, NOW.plus(Duration.ofDays(8)))))
                .isInstanceOf(FieldValidationException.class)
                .hasMessage("can be at most 7 days ahead");
        assertThatThrownBy(() -> service.reserve(new CreateReservationRequest(
                        7L, "Asha", "UP16AB1234", 30, NOW.minus(Duration.ofHours(1)))))
                .isInstanceOf(FieldValidationException.class)
                .hasMessage("must not be in the past");
    }

    @Test
    void holdingAScheduledBookingReservesItsFreeSpace() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.FREE);
        Reservation booking = scheduled(space);

        assertThat(service.holdScheduled(100L, NOW)).isEqualTo(ReservationService.HoldOutcome.HELD);
        assertThat(booking.getStatus()).isEqualTo(ReservationStatus.ACTIVE);
        assertThat(space.getStatus()).isEqualTo(SpaceStatus.RESERVED);
    }

    @Test
    void aBookingWhoseSpaceWasTakenMovesToTheNearestOpenSpace() {
        Level level = TestData.level(1L);
        Space taken = TestData.space(7L, "L1-A07", SpaceStatus.OCCUPIED, SpaceType.STANDARD, level, 80, 40);
        Space near = TestData.space(8L, "L1-A08", SpaceStatus.FREE, SpaceType.STANDARD, level, 136, 40);
        Space nearer = TestData.space(9L, "L1-A06", SpaceStatus.FREE, SpaceType.STANDARD, level, 24, 40);
        Reservation booking = scheduled(taken);
        when(spaces.findByGarageAndStatus(1L, SpaceStatus.FREE)).thenReturn(List.of(near, nearer));
        // The nearer space already has a booking in that slot.
        when(reservations.findLiveOverlapping(eq(9L), any(), any(), any())).thenReturn(List.of(booking));

        assertThat(service.holdScheduled(100L, NOW)).isEqualTo(ReservationService.HoldOutcome.MOVED);
        assertThat(booking.getSpace()).isSameAs(near);
        assertThat(booking.getMovedFromCode()).isEqualTo("L1-A07");
        assertThat(booking.getStatus()).isEqualTo(ReservationStatus.ACTIVE);
        assertThat(near.getStatus()).isEqualTo(SpaceStatus.RESERVED);
    }

    @Test
    void withNoSpaceToMoveToTheBookingWaits() {
        Reservation booking = scheduled(TestData.space(7L, "L1-A07", SpaceStatus.OCCUPIED));
        when(spaces.findByGarageAndStatus(1L, SpaceStatus.FREE)).thenReturn(List.of());

        assertThat(service.holdScheduled(100L, NOW)).isEqualTo(ReservationService.HoldOutcome.WAITING);
        assertThat(booking.getStatus()).isEqualTo(ReservationStatus.SCHEDULED);
    }

    @Test
    void cancellingAScheduledBookingLeavesTheSpaceAlone() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.RESERVED); // held for someone else
        Reservation booking = scheduled(space);

        service.cancel(100L);

        assertThat(booking.getStatus()).isEqualTo(ReservationStatus.CANCELLED);
        assertThat(space.getStatus()).isEqualTo(SpaceStatus.RESERVED);
        verifyNoInteractions(recorder);
    }

    private Reservation scheduled(Space space) {
        Reservation r = new Reservation(space, "Asha", "UP16AB1234", NOW.plus(Duration.ofMinutes(8)),
                NOW.plus(Duration.ofMinutes(38)), null, ReservationStatus.SCHEDULED);
        ReflectionTestUtils.setField(r, "id", 100L);
        when(reservations.findById(100L)).thenReturn(Optional.of(r));
        return r;
    }

    // ---- pricing and checkout ------------------------------------------------------------------

    @Test
    void theRateForTheSpaceSetsThePrice() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.FREE);
        when(spaces.findById(7L)).thenReturn(Optional.of(space));

        ReservationResponse created = service.reserve(new CreateReservationRequest(7L, "Asha", "UP16AB1234", 45));

        assertThat(created.amountPaise()).isEqualTo(3000); // Rs 40/h for 45 min
        assertThat(created.paymentStatus()).isEqualTo(PaymentStatus.UNPAID);
    }

    @Test
    void payingIssuesAReceiptAndCancellingRefunds() {
        Reservation booking = scheduled(TestData.space(7L, "L1-A07", SpaceStatus.FREE));
        booking.setPrice(2000);

        ReservationResponse paid = service.pay(100L, PaymentMethod.UPI, null);
        assertThat(paid.paymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(paid.receiptNumber()).isEqualTo("PP-20261212-000100");
        assertThatThrownBy(() -> service.pay(100L, PaymentMethod.CARD, null)).isInstanceOf(ConflictException.class);

        service.cancel(100L);
        assertThat(booking.getPaymentStatus()).isEqualTo(PaymentStatus.REFUNDED);
    }

    @Test
    void onlyTheOwnerCanPayForAnAccountsReservation() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.FREE);
        Reservation r = new Reservation(space, "Asha", "UP16AB1234", NOW, NOW.plusSeconds(1800), 42L);
        ReflectionTestUtils.setField(r, "id", 100L);
        when(reservations.findById(100L)).thenReturn(Optional.of(r));

        assertThatThrownBy(() -> service.pay(100L, PaymentMethod.UPI, null)).isInstanceOf(ForbiddenException.class);
        assertThat(service.pay(100L, PaymentMethod.UPI, new com.parkpulse.account.Caller(42L, "Asha", false))
                .paymentStatus()).isEqualTo(PaymentStatus.PAID);
    }

    @Test
    void aReceiptBreaksOutTheGstAndNeedsAPayment() {
        Reservation booking = scheduled(TestData.space(7L, "L1-A07", SpaceStatus.FREE));
        booking.setPrice(2000);
        assertThatThrownBy(() -> service.receipt(100L, null)).isInstanceOf(NotFoundException.class);

        service.pay(100L, PaymentMethod.WALLET, null);
        ReservationDtos.Receipt receipt = service.receipt(100L, null);

        assertThat(receipt.totalPaise()).isEqualTo(2000);
        assertThat(receipt.gstPaise()).isEqualTo(305); // 2000 * 18 / 118
        assertThat(receipt.minutes()).isEqualTo(30);
        assertThat(receipt.garageName()).isEqualTo("Central Plaza");
    }

    // ---- check-in ------------------------------------------------------------------------------

    @Test
    void checkingInWithThePassFulfilsTheReservation() {
        Space space = TestData.space(7L, "L1-A07", SpaceStatus.RESERVED);
        Reservation r = new Reservation(space, "Asha", "UP16AB1234", NOW, NOW.plusSeconds(1800));
        ReflectionTestUtils.setField(r, "id", 100L);
        when(reservations.findById(100L)).thenReturn(Optional.of(r));
        when(reservations.findByCheckInCode(r.getCheckInCode())).thenReturn(Optional.of(r));

        ReservationResponse checkedIn = service.checkIn(r.getCheckInCode().toLowerCase());

        assertThat(checkedIn.status()).isEqualTo(ReservationStatus.FULFILLED);
        assertThat(space.getStatus()).isEqualTo(SpaceStatus.OCCUPIED);
        assertThatThrownBy(() -> service.checkIn(r.getCheckInCode()))
                .isInstanceOf(ConflictException.class)
                .hasMessage("This pass has already been used to check in.");
    }

    @Test
    void aScheduledPassWorksFromTenMinutesBeforeTheSlot() {
        Reservation early = scheduled(TestData.space(7L, "L1-A07", SpaceStatus.FREE));
        ReflectionTestUtils.setField(early, "startsAt", NOW.plus(Duration.ofMinutes(30)));
        when(reservations.findByCheckInCode(early.getCheckInCode())).thenReturn(Optional.of(early));
        assertThatThrownBy(() -> service.checkIn(early.getCheckInCode()))
                .isInstanceOf(ConflictException.class)
                .hasMessageStartingWith("Too early");

        ReflectionTestUtils.setField(early, "startsAt", NOW.plus(Duration.ofMinutes(8)));
        assertThat(service.checkIn(early.getCheckInCode()).status()).isEqualTo(ReservationStatus.FULFILLED);
    }

    @Test
    void codesAreEightUnambiguousCharacters() {
        for (int i = 0; i < 200; i++) {
            assertThat(CheckInCodes.next()).matches("[A-HJKMNP-Z2-9]{8}");
        }
        assertThat(CheckInCodes.normalise(" abcd-2345 ")).isEqualTo("ABCD2345");
    }
}
