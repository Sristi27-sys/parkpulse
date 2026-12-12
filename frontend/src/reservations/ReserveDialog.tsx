import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useGetSpacesQuery, useReserveMutation } from '../api/parkpulseApi';
import { problemOf } from '../api/problem';
import type { Reservation, Space } from '../api/types';
import { useSession } from '../auth/useSession';
import { nearestFreeSpace } from '../map/nearest';
import { statusLabels } from '../theme';
import { readDriverName, readPlate, rememberDriver } from './plateStorage';
import { validateReservation, type ReservationErrors, type ReservationFields } from './validation';

const MINUTE_OPTIONS = [15, 30, 45, 60, 90, 120];
/** Tall enough for a two-line alert with an action button, the largest thing the slot shows. */
const NOTICE_MIN_HEIGHT = 72;

interface ReserveDialogProps {
  space: Space | null;
  onClose: () => void;
  onReserved: (reservation: Reservation) => void;
}

export function ReserveDialog({ space, onClose, onReserved }: ReserveDialogProps) {
  return (
    <Dialog open={space !== null} onClose={onClose} fullWidth maxWidth="xs">
      {/* Keyed by the space that was clicked, so each opening starts with a fresh form. */}
      {space && (
        <ReserveForm key={space.id} initial={space} onClose={onClose} onReserved={onReserved} />
      )}
    </Dialog>
  );
}

function ReserveForm({
  initial,
  onClose,
  onReserved,
}: { initial: Space } & Omit<ReserveDialogProps, 'space'>) {
  const session = useSession();
  const [target, setTarget] = useState<Space>(initial);
  const [fields, setFields] = useState<ReservationFields>({
    driverName: readDriverName() || (session?.user.displayName ?? ''),
    plate: readPlate(),
    minutes: 30,
  });
  const [errors, setErrors] = useState<ReservationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [reserve, { isLoading }] = useReserveMutation();

  // Watch the space live while the form is open: during a rush another car can take it while you
  // type. (Our own RESERVED event can arrive before the HTTP response, hence the isLoading guard.)
  const { data: levelSpaces } = useGetSpacesQuery(target.levelId);
  const live = levelSpaces?.find((s) => s.id === target.id) ?? target;
  const taken = live.status !== 'FREE' && !isLoading;
  const alternative = taken ? nearestFreeSpace(levelSpaces, live) : null;

  const set = <K extends keyof ReservationFields>(key: K, value: ReservationFields[K]) => {
    setFields((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const switchTo = (space: Space) => {
    setTarget(space);
    setServerError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validateReservation(fields);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0 || taken) return;

    const result = await reserve({ spaceId: target.id, ...fields });
    if ('data' in result && result.data) {
      rememberDriver(fields.driverName, fields.plate);
      onReserved(result.data);
      return;
    }
    const problem = problemOf(result.error);
    if (problem?.errors?.length) {
      setErrors(
        Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) as ReservationErrors,
      );
    }
    // A 409 means the space was taken between the last update and our request; the live status
    // (and the alternative offered below) catches up with the next event.
    setServerError(
      problem?.status === 409
        ? (problem.detail ?? 'This space was just taken.')
        : (problem?.detail ?? 'Could not reserve the space.'),
    );
  };

  return (
    <form onSubmit={submit} noValidate aria-label={`Reserve ${target.code}`}>
      <DialogTitle>Reserve {target.code}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {/* One fixed-height slot for the intro or a warning, so when the space is taken mid-form
              the fields (and the pointer over them) do not jump down. */}
          <Box
            data-testid="reserve-notice"
            sx={{ minHeight: NOTICE_MIN_HEIGHT, display: 'flex', alignItems: 'center' }}
          >
            {taken ? (
              <Alert
                severity="warning"
                sx={{ width: '100%' }}
                action={
                  alternative && (
                    <Button color="inherit" size="small" onClick={() => switchTo(alternative)}>
                      Take {alternative.code}
                    </Button>
                  )
                }
              >
                {target.code} was just taken ({statusLabels[live.status].toLowerCase()}).{' '}
                {alternative
                  ? `Nearest free: ${alternative.code}.`
                  : 'No free spaces are left on this level.'}
              </Alert>
            ) : serverError ? (
              <Alert severity="error" sx={{ width: '100%' }}>
                {serverError}
              </Alert>
            ) : (
              <Typography variant="body2" color="text.secondary">
                The space is held for you and turns amber on everyone’s map.
                {target.type === 'EV' && ' It has an EV charger.'}
                {target.type === 'ACCESSIBLE' && ' It is an accessible space.'}
                {session && ` Saved to ${session.user.displayName}’s reservations.`}
              </Typography>
            )}
          </Box>
          <TextField
            label="Driver name"
            value={fields.driverName}
            onChange={(e) => set('driverName', e.target.value)}
            error={Boolean(errors.driverName)}
            helperText={errors.driverName}
            autoFocus
            required
          />
          <TextField
            label="Number plate"
            value={fields.plate}
            onChange={(e) => set('plate', e.target.value.toUpperCase())}
            error={Boolean(errors.plate)}
            helperText={errors.plate ?? 'e.g. UP16 AB 1234'}
            required
          />
          <TextField
            select
            label="Hold for"
            value={fields.minutes}
            onChange={(e) => set('minutes', Number(e.target.value))}
            error={Boolean(errors.minutes)}
            helperText={errors.minutes}
          >
            {MINUTE_OPTIONS.map((m) => (
              <MenuItem key={m} value={m}>
                {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" loading={isLoading} disabled={taken}>
          Reserve
        </Button>
      </DialogActions>
    </form>
  );
}
