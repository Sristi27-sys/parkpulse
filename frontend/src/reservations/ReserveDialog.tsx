import {
  Alert,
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
import { useReserveMutation } from '../api/parkpulseApi';
import { problemOf } from '../api/problem';
import type { Reservation, Space } from '../api/types';
import { readPlate, rememberPlate } from './plateStorage';
import { validateReservation, type ReservationErrors, type ReservationFields } from './validation';

const MINUTE_OPTIONS = [15, 30, 45, 60, 90, 120];

interface ReserveDialogProps {
  space: Space | null;
  onClose: () => void;
  onReserved: (reservation: Reservation) => void;
}

export function ReserveDialog({ space, onClose, onReserved }: ReserveDialogProps) {
  return (
    <Dialog open={space !== null} onClose={onClose} fullWidth maxWidth="xs">
      {/* Keyed by space so each opening starts with a clean form. */}
      {space && (
        <ReserveForm key={space.id} space={space} onClose={onClose} onReserved={onReserved} />
      )}
    </Dialog>
  );
}

function ReserveForm({
  space,
  onClose,
  onReserved,
}: { space: Space } & Omit<ReserveDialogProps, 'space'>) {
  const [fields, setFields] = useState<ReservationFields>({
    driverName: '',
    plate: readPlate(),
    minutes: 30,
  });
  const [errors, setErrors] = useState<ReservationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [reserve, { isLoading }] = useReserveMutation();

  const set = <K extends keyof ReservationFields>(key: K, value: ReservationFields[K]) => {
    setFields((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validateReservation(fields);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;

    const result = await reserve({ spaceId: space.id, ...fields });
    if ('data' in result && result.data) {
      rememberPlate(fields.plate);
      onReserved(result.data);
      return;
    }
    const problem = problemOf(result.error);
    if (problem?.errors?.length) {
      setErrors(
        Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) as ReservationErrors,
      );
    }
    setServerError(
      problem?.status === 409
        ? `${problem.detail ?? 'This space was just taken.'} Pick another free space.`
        : (problem?.detail ?? 'Could not reserve the space.'),
    );
  };

  return (
    <form onSubmit={submit} noValidate aria-label={`Reserve ${space.code}`}>
      <DialogTitle>Reserve {space.code}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            The space is held for you and turns amber on everyone’s map.
            {space.type === 'EV' && ' It has an EV charger.'}
            {space.type === 'ACCESSIBLE' && ' It is an accessible space.'}
          </Typography>
          {serverError && <Alert severity="error">{serverError}</Alert>}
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
        <Button type="submit" variant="contained" loading={isLoading}>
          Reserve
        </Button>
      </DialogActions>
    </form>
  );
}
