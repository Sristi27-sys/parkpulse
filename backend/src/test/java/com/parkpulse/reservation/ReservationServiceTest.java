package com.parkpulse.reservation;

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

import com.parkpulse.common.ConflictException;
import com.parkpulse.common.NotFoundException;
import com.parkpulse.garage.OccupancyEventType;
import com.parkpulse.garage.Space;
import com.parkpulse.garage.SpaceRepository;
import com.parkpulse.garage.SpaceStatus;
import com.parkpulse.garage.SpaceStatusRecorder;
import com.parkpulse.reservation.ReservationDtos.CreateReservationRequest;
import com.parkpulse.reservation.ReservationDtos.ReservationResponse;
import com.parkpulse.support.TestData;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ReservationServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-12T09:30:00Z");

    private final ReservationRepository reservations = mock(ReservationRepository.class);
    private final SpaceRepository spaces = mock(SpaceRepository.class);
    private final SpaceStatusRecorder recorder = mock(SpaceStatusRecorder.class);
    private final ReservationService service =
            new ReservationService(reservations, spaces, recorder, Clock.fixed(NOW, ZoneOffset.UTC));

    @BeforeEach
    void recorderAppliesTheStatus() {
        doAnswer(inv -> {
            Space space = inv.getArgument(0);
            space.changeStatus(inv.getArgument(1), inv.getArgument(2));
            return null;
        }).when(recorder).change(any(), any(), any(), any());
        when(reservations.save(any())).thenAnswer(inv -> {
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
}
