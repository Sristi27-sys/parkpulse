import {
  InputAdornment,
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
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import {
  useGetQuoteQuery,
  useGetSpaceSlotsQuery,
  useGetSpacesQuery,
  useReserveMutation,
} from '../api/parkpulseApi';
import { problemOf } from '../api/problem';
import type { Reservation, Space } from '../api/types';
import { useSession } from '../auth/useSession';
import { demandNote } from '../billing/demand';
import { rupees, slotLabel, toLocalInput } from '../format';
import { nearestFreeSpace } from '../map/nearest';
import { PlateScanButton } from '../ocr/PlateScanButton';
import { statusLabels } from '../theme';
import { readDriverName, readPlate, rememberDriver } from './plateStorage';
import {
  MAX_AHEAD_MS,
  PLATE_PATTERN,
  validateReservation,
  type ReservationErrors,
  type ReservationFields,
} from './validation';

const MINUTE_OPTIONS = [15, 30, 45, 60, 90, 120];
/** Tall enough for a two-line alert with an action button, the largest thing the slot shows. */
const NOTICE_MIN_HEIGHT = 72;

type When = 'now' | 'later';

/** The next whole half hour at least an hour away: a sensible first suggestion for "later". */
function defaultLaterStart(now: number): Date {
  const halfHour = 30 * 60_000;
  return new Date(Math.ceil((now + 60 * 60_000) / halfHour) * halfHour);
}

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
  const [fields, setFields] = useState<Omit<ReservationFields, 'startsAt'>>({
    driverName: readDriverName() || (session?.user.displayName ?? ''),
    plate: readPlate(),
    minutes: 30,
  });
  const [when, setWhen] = useState<When>('now');
  // <input type="datetime-local"> value, in the browser's time zone.
  const [laterInput, setLaterInput] = useState(() => toLocalInput(defaultLaterStart(Date.now())));
  // Picker bounds, fixed when the dialog opens (the API re-checks them on submit).
  const [bounds] = useState(() => ({
    min: toLocalInput(new Date()),
    max: toLocalInput(new Date(Date.now() + MAX_AHEAD_MS)),
  }));
  const later = when === 'later';
  const [errors, setErrors] = useState<ReservationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [reserve, { isLoading }] = useReserveMutation();

  // Watch the space live while the form is open: during a rush another car can take it while you
  // type. (Our own RESERVED event can arrive before the HTTP response, hence the isLoading guard.)
  const { data: levelSpaces } = useGetSpacesQuery(target.levelId);
  const live = levelSpaces?.find((s) => s.id === target.id) ?? target;
  // Only matters for "now": a later slot does not need the space to be free at the moment.
  const taken = !later && live.status !== 'FREE' && !isLoading;
  const alternative = taken ? nearestFreeSpace(levelSpaces, live) : null;
  const { data: slots } = useGetSpaceSlotsQuery(target.id);
  // A later slot is priced at the occupancy forecast for its hour.
  const laterStart = later && laterInput ? new Date(laterInput) : null;
  const { data: quote } = useGetQuoteQuery({
    spaceId: target.id,
    minutes: fields.minutes,
    ...(laterStart && !Number.isNaN(laterStart.getTime())
      ? { startsAt: laterStart.toISOString() }
      : {}),
    // A plate with a monthly pass here books for free.
    ...(PLATE_PATTERN.test(fields.plate) ? { plate: fields.plate } : {}),
  });
  const surge = quote ? demandNote(quote, later) : null;

  const request = (): ReservationFields =>
    later ? { ...fields, startsAt: new Date(laterInput).toISOString() } : fields;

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
    const body = later && !laterInput ? { ...fields, startsAt: 'invalid' } : request();
    const found = validateReservation(body);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0 || taken) return;

    const result = await reserve({ spaceId: target.id, ...body });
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
          <ToggleButtonGroup
            value={when}
            exclusive
            fullWidth
            size="small"
            onChange={(_, value: When | null) => {
              if (!value) return;
              setWhen(value);
              setServerError(null);
              setErrors((e) => ({ ...e, startsAt: undefined }));
            }}
            aria-label="When"
          >
            <ToggleButton value="now">Now</ToggleButton>
            <ToggleButton value="later">Later</ToggleButton>
          </ToggleButtonGroup>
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
                {later
                  ? 'Booked for later: the space is held for you from 10 minutes before the start. ' +
                    'If a car is parked there by then, you get the nearest free one.'
                  : 'The space is held for you and turns amber on everyone’s map.'}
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
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <PlateScanButton onPlate={(plate) => set('plate', plate)} />
                  </InputAdornment>
                ),
              },
            }}
          />
          {later && (
            <TextField
              label="Starts at"
              type="datetime-local"
              value={laterInput}
              onChange={(e) => {
                setLaterInput(e.target.value);
                setErrors((er) => ({ ...er, startsAt: undefined }));
              }}
              error={Boolean(errors.startsAt)}
              helperText={errors.startsAt ?? 'Up to 7 days ahead'}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: {
                  min: bounds.min,
                  max: bounds.max,
                  step: 300,
                },
              }}
              required
            />
          )}
          <TextField
            select
            label={later ? 'For' : 'Hold for'}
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
          {quote && (
            <Typography variant="body2" aria-label="Price">
              <strong>{rupees(quote.amountPaise)}</strong>{' '}
              <Typography component="span" variant="body2" color="text.secondary">
                ({rupees(quote.paisePerHour)}/h, GST included · pay now or later from Reservations)
              </Typography>
              {quote.passNumber && (
                <Typography
                  component="span"
                  variant="body2"
                  aria-label="Monthly pass"
                  sx={{ display: 'block' }}
                >
                  Covered by monthly pass {quote.passNumber}: nothing to pay.
                </Typography>
              )}
              {surge && !quote.passNumber && (
                <Typography
                  component="span"
                  variant="body2"
                  aria-label="Demand pricing"
                  sx={{ display: 'block' }}
                >
                  {surge}
                </Typography>
              )}
            </Typography>
          )}
          {slots && slots.length > 0 && (
            <Box aria-label={`Booked slots for ${target.code}`}>
              <Typography variant="caption" color="text.secondary">
                Already booked
              </Typography>
              {slots.slice(0, 4).map((slot) => (
                <Typography key={slot.startsAt} variant="body2">
                  {slotLabel(slot.startsAt, slot.expiresAt)}
                </Typography>
              ))}
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" loading={isLoading} disabled={taken}>
          {later ? 'Book' : 'Reserve'}
        </Button>
      </DialogActions>
    </form>
  );
}
