import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  InputAdornment,
  Link,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router';
import {
  useGetAdminStatsQuery,
  useGetRatesQuery,
  useUpdateRatesMutation,
} from '../api/parkpulseApi';
import { ActivityCard } from '../admin/ActivityCard';
import { BusyHoursCard } from '../admin/BusyHoursCard';
import { DemandPricingCard } from '../admin/DemandPricingCard';
import { MonthTakingsCard } from '../admin/MonthTakingsCard';
import { PassPriceForm } from '../admin/PassPriceForm';
import { messageOf } from '../api/problem';
import type { Rate, SpaceType } from '../api/types';
import { useAppSelector } from '../app/hooks';
import { useSession } from '../auth/useSession';
import { rupees } from '../format';
import { GaragePicker } from '../garage/GaragePicker';
import { useGarage } from '../garage/useGarage';

const TYPES: { type: SpaceType; label: string }[] = [
  { type: 'STANDARD', label: 'Standard' },
  { type: 'EV', label: 'EV charging' },
  { type: 'ACCESSIBLE', label: 'Accessible' },
];

export default function AdminPage() {
  const mode = useAppSelector((s) => s.connection.mode);
  const session = useSession();
  const { garageId, garage } = useGarage();
  // As with the simulator: the live API needs the admin; the demo backend is this browser's own.
  const canUse = mode === 'demo' || session?.user.role === 'ADMIN';

  return (
    <Stack spacing={2.5}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 2,
          justifyContent: 'space-between',
          alignItems: 'flex-end',
        }}
      >
        <Box>
          <Typography variant="h1">Admin</Typography>
          <Typography color="text.secondary">
            Today at {garage?.name ?? 'the garage'} so far, takings month by month, its busiest
            hours, what parking costs there as it fills, and who changed what.
          </Typography>
        </Box>
        <GaragePicker />
      </Box>
      {!canUse ? (
        <Alert severity="info">
          Only the admin can see this page.
          {session ? ' Your account is not an admin.' : ' Sign in as the admin to use it.'}
        </Alert>
      ) : (
        <>
          {mode === 'demo' && (
            <Alert severity="info">
              Demo mode: these figures and rates belong to the demo running in your browser.
            </Alert>
          )}
          <TodayStats garageId={garageId} />
          <MonthTakingsCard garageId={garageId} />
          <BusyHoursCard garageId={garageId} />
          <RatesForm key={garageId} garageId={garageId} />
          <DemandPricingCard key={`demand-${garageId}`} garageId={garageId} />
          <PassPriceForm key={`pass-${garageId}`} garageId={garageId} />
          <ActivityCard />
          <Typography variant="body2" color="text.secondary">
            The sensor simulator has its own page:{' '}
            <Link component={RouterLink} to="/simulator">
              Simulator
            </Link>
            .
          </Typography>
        </>
      )}
    </Stack>
  );
}

function TodayStats({ garageId }: { garageId: number }) {
  const { data: stats, error } = useGetAdminStatsQuery(garageId, { pollingInterval: 15_000 });
  if (error) return <Alert severity="error">{messageOf(error)}</Alert>;
  const tiles = [
    { label: 'Bookings today', value: stats?.bookingsToday },
    { label: 'Held right now', value: stats?.activeHolds },
    { label: 'Booked for later', value: stats?.scheduled },
    { label: 'Paid today', value: stats?.paidToday },
    {
      label: 'Takings today',
      value: stats ? rupees(stats.revenuePaiseToday) : undefined,
    },
  ];
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(5, 1fr)' },
      }}
    >
      {tiles.map((t) => (
        <Card key={t.label}>
          <CardContent>
            <Typography variant="body2" color="text.secondary">
              {t.label}
            </Typography>
            <Typography variant="h5" component="p" aria-label={t.label}>
              {t.value ?? <Skeleton width={48} />}
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}

function RatesForm({ garageId }: { garageId: number }) {
  const { data: rates } = useGetRatesQuery(garageId);
  const [save, { isLoading, error, isSuccess, reset }] = useUpdateRatesMutation();
  const [draft, setDraft] = useState<Partial<Record<SpaceType, string>>>({});

  const valueOf = (type: SpaceType) =>
    draft[type] ?? String((rates?.find((r) => r.spaceType === type)?.paisePerHour ?? 0) / 100);
  const problemOf = (type: SpaceType) => {
    const rupeesPerHour = Number(valueOf(type));
    return Number.isFinite(rupeesPerHour) && rupeesPerHour >= 1 && rupeesPerHour <= 1000
      ? null
      : '₹1 to ₹1,000';
  };
  const invalid = TYPES.some((t) => problemOf(t.type) !== null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (invalid) return;
    const body: Rate[] = TYPES.map((t) => ({
      spaceType: t.type,
      paisePerHour: Math.round(Number(valueOf(t.type)) * 100),
    }));
    void save({ garageId, rates: body })
      .unwrap()
      .then(() => setDraft({}))
      .catch(() => undefined);
  };

  return (
    <Card component="form" onSubmit={submit} noValidate sx={{ maxWidth: 640 }}>
      <CardContent>
        <Typography variant="h6" component="h2">
          Hourly rates
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          GST included. New bookings use the new rates; existing bookings keep the price they were
          quoted.
        </Typography>
        {rates ? (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {TYPES.map((t) => (
              <TextField
                key={t.type}
                label={t.label}
                type="number"
                size="small"
                value={valueOf(t.type)}
                onChange={(e) => {
                  reset();
                  setDraft((d) => ({ ...d, [t.type]: e.target.value }));
                }}
                error={problemOf(t.type) !== null}
                helperText={problemOf(t.type) ?? 'per hour'}
                slotProps={{
                  input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
                  htmlInput: { min: 1, max: 1000, step: 1 },
                }}
              />
            ))}
          </Stack>
        ) : (
          <Skeleton height={56} />
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {messageOf(error)}
          </Alert>
        )}
        {isSuccess && (
          <Alert severity="success" sx={{ mt: 2 }}>
            Rates saved.
          </Alert>
        )}
        <Button type="submit" variant="contained" sx={{ mt: 2 }} disabled={invalid || isLoading}>
          Save rates
        </Button>
      </CardContent>
    </Card>
  );
}
