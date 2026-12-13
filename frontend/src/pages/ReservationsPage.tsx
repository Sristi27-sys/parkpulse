import SearchIcon from '@mui/icons-material/Search';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  useCancelReservationMutation,
  useGetMyReservationsQuery,
  useGetReservationsQuery,
} from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import type { Reservation, ReservationStatus } from '../api/types';
import { AuthDialog } from '../auth/AuthDialog';
import { useSession } from '../auth/useSession';
import { PayDialog } from '../billing/PayDialog';
import { PassDialog } from '../checkin/PassDialog';
import { PlateScanButton } from '../ocr/PlateScanButton';
import { MyPasses } from '../passes/MyPasses';
import { countdown, rupees, slotLabel, startsIn } from '../format';
import { useNow } from '../hooks/useNow';
import { RouteDialog } from '../map/RouteDialog';
import { readPlate } from '../reservations/plateStorage';
import { PLATE_PATTERN } from '../reservations/validation';

const STATUS_COLOR: Record<
  ReservationStatus,
  'success' | 'default' | 'warning' | 'info' | 'primary'
> = {
  SCHEDULED: 'primary',
  ACTIVE: 'success',
  FULFILLED: 'info',
  EXPIRED: 'default',
  CANCELLED: 'warning',
};

export default function ReservationsPage() {
  const [params, setParams] = useSearchParams();
  const plate = params.get('plate') ?? '';
  const [input, setInput] = useState(plate || readPlate());
  const [inputError, setInputError] = useState<string | null>(null);
  // Poll so a reservation that expires or is fulfilled updates its status here too.
  const { data, isFetching, error } = useGetReservationsQuery(plate, {
    skip: !plate,
    pollingInterval: 10_000,
  });

  const search = (event: FormEvent) => {
    event.preventDefault();
    if (!PLATE_PATTERN.test(input)) {
      setInputError('4–16 letters, digits, spaces or hyphens');
      return;
    }
    setInputError(null);
    setParams({ plate: input.trim() });
  };

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h1">Reservations</Typography>
        <Typography color="text.secondary">
          Your reservations, or look up the reservations for any number plate.
        </Typography>
      </Box>

      <MyReservations />
      <SignedIn>
        <MyPasses />
      </SignedIn>

      <Typography variant="h2" component="h2">
        Find by number plate
      </Typography>

      <Box
        component="form"
        onSubmit={search}
        sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}
      >
        <TextField
          label="Number plate"
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          error={Boolean(inputError)}
          helperText={inputError}
          size="small"
          sx={{ flex: 1, maxWidth: 360 }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <PlateScanButton
                    onPlate={(scanned) => {
                      setInput(scanned);
                      setInputError(null);
                      setParams({ plate: scanned });
                    }}
                  />
                </InputAdornment>
              ),
            },
          }}
        />
        <Button type="submit" variant="contained">
          Find
        </Button>
      </Box>

      {error && <Alert severity="error">{messageOf(error)}</Alert>}
      {isFetching && !data && <CircularProgress size={28} />}
      {plate && data?.length === 0 && (
        <Alert severity="info">
          No reservations for {plate}. Reserve a free space on the live map.
        </Alert>
      )}
      <Stack spacing={1.5}>
        {data?.map((r) => (
          <ReservationCard key={r.id} reservation={r} />
        ))}
      </Stack>
    </Stack>
  );
}

function SignedIn({ children }: { children: ReactNode }) {
  return useSession() ? children : null;
}

/** Signed in: every reservation made from the account. Guest: an invitation to sign in. */
function MyReservations() {
  const session = useSession();
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data, isFetching, error } = useGetMyReservationsQuery(undefined, {
    skip: !session,
    pollingInterval: 10_000,
  });

  if (!session) {
    return (
      <Alert
        severity="info"
        action={
          <Button color="inherit" size="small" onClick={() => setDialogOpen(true)}>
            Sign in
          </Button>
        }
      >
        Sign in to keep all your reservations in one place and to buy monthly passes. Guests can
        still reserve and look them up by number plate.
        <AuthDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
      </Alert>
    );
  }

  return (
    <Stack spacing={1.5} component="section" aria-label="My reservations">
      <Typography variant="h2" component="h2">
        My reservations
      </Typography>
      {error && <Alert severity="error">{messageOf(error)}</Alert>}
      {isFetching && !data && <CircularProgress size={28} />}
      {data?.length === 0 && (
        <Alert severity="info">
          No reservations yet. Reserve a free space on the live map while signed in.
        </Alert>
      )}
      {data?.map((r) => (
        <ReservationCard key={r.id} reservation={r} />
      ))}
    </Stack>
  );
}

function ReservationCard({ reservation: r }: { reservation: Reservation }) {
  const now = useNow(1_000);
  const [cancel, { isLoading, error }] = useCancelReservationMutation();
  const [paying, setPaying] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showRoute, setShowRoute] = useState(false);
  const payable =
    r.paymentStatus === 'UNPAID' &&
    r.amountPaise > 0 &&
    (r.status === 'SCHEDULED' || r.status === 'ACTIVE' || r.status === 'FULFILLED');
  const active = r.status === 'ACTIVE';
  const scheduled = r.status === 'SCHEDULED';
  const overdue = active && Date.parse(r.expiresAt) <= now;

  return (
    <Card>
      <CardContent
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 2,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Typography variant="h2" component="h3">
              {r.spaceCode}
            </Typography>
            <Chip size="small" label={r.status} color={STATUS_COLOR[r.status]} />
          </Box>
          <Typography variant="body2" color="text.secondary">
            {r.driverName} · {r.plate} · {slotLabel(r.startsAt, r.expiresAt)}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 0.5, flexWrap: 'wrap' }}>
            {r.amountPaise > 0 && (
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {rupees(r.amountPaise)}
              </Typography>
            )}
            {r.paymentStatus !== 'UNPAID' && (
              <Chip
                size="small"
                variant="outlined"
                color={r.paymentStatus === 'PAID' ? 'success' : 'warning'}
                label={r.paymentStatus === 'PAID' ? 'Paid' : 'Refunded'}
              />
            )}
            {payable && (
              <Button size="small" variant="contained" onClick={() => setPaying(true)}>
                Pay {rupees(r.amountPaise)}
              </Button>
            )}
            {(active || scheduled) && (
              <Button size="small" variant="outlined" onClick={() => setShowPass(true)}>
                Pass
              </Button>
            )}
            {(active || scheduled) && (
              <Button size="small" variant="outlined" onClick={() => setShowRoute(true)}>
                Route
              </Button>
            )}
            {r.receiptNumber && (
              <Button size="small" component={Link} to={`/receipt/${r.id}`}>
                Receipt
              </Button>
            )}
          </Box>
          {r.movedFromCode && (
            <Typography variant="body2" color="warning.main">
              Moved from {r.movedFromCode}: a car was parked there when your slot began.
            </Typography>
          )}
        </Box>
        {scheduled && (
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="caption" color="text.secondary">
                Starts
              </Typography>
              <Typography variant="h6" component="p" sx={{ fontWeight: 700 }}>
                {startsIn(r.startsAt, now)}
              </Typography>
            </Box>
            <Button
              variant="outlined"
              color="error"
              loading={isLoading}
              onClick={() => void cancel(r.id)}
            >
              Cancel
            </Button>
          </Box>
        )}
        {active && (
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="caption" color="text.secondary">
                {overdue ? 'Expiring…' : 'Expires in'}
              </Typography>
              <Typography
                variant="h5"
                component="p"
                sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}
                aria-label="Time left"
              >
                {countdown(r.expiresAt, now)}
              </Typography>
            </Box>
            <Button
              variant="outlined"
              color="error"
              loading={isLoading}
              onClick={() => void cancel(r.id)}
            >
              Cancel
            </Button>
          </Box>
        )}
        {error && (
          <Alert severity="error" sx={{ width: '100%' }}>
            {messageOf(error)}
          </Alert>
        )}
        <PassDialog reservation={showPass ? r : null} onClose={() => setShowPass(false)} />
        <RouteDialog target={showRoute ? r : null} onClose={() => setShowRoute(false)} />
        <PayDialog
          reservation={paying ? r : null}
          onClose={() => setPaying(false)}
          onPaid={() => setPaying(false)}
        />
      </CardContent>
    </Card>
  );
}
