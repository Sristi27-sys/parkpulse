import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  FormControlLabel,
  InputAdornment,
  Skeleton,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useGetDemandPricingQuery, useUpdateDemandPricingMutation } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import type { DemandPricing } from '../api/types';
import { demandProblems, tierLabel } from '../billing/demand';

type NumberField = Exclude<keyof DemandPricing, 'enabled'>;

const ROWS: {
  tier: string;
  threshold: NumberField;
  thresholdLabel: string;
  change: NumberField;
  changeLabel: string;
}[] = [
  {
    tier: 'Quiet',
    threshold: 'quietBelow',
    thresholdLabel: 'Below',
    change: 'quietDiscount',
    changeLabel: 'Discount',
  },
  {
    tier: 'Busy',
    threshold: 'busyFrom',
    thresholdLabel: 'From',
    change: 'busySurcharge',
    changeLabel: 'Surcharge',
  },
  {
    tier: 'Nearly full',
    threshold: 'fullFrom',
    thresholdLabel: 'From',
    change: 'fullSurcharge',
    changeLabel: 'Surcharge',
  },
];

/** Admin: how the hourly rate moves as the garage fills, and what that means right now. */
export function DemandPricingCard({ garageId }: { garageId: number }) {
  const { data, error: loadError } = useGetDemandPricingQuery(garageId, {
    pollingInterval: 30_000,
  });
  const [save, { isLoading, error, isSuccess, reset }] = useUpdateDemandPricingMutation();
  const [draft, setDraft] = useState<Partial<Record<keyof DemandPricing, string | boolean>>>({});

  if (loadError) return <Alert severity="error">{messageOf(loadError)}</Alert>;

  const rule: DemandPricing | null = data
    ? {
        enabled: (draft.enabled as boolean | undefined) ?? data.rule.enabled,
        ...(Object.fromEntries(
          ROWS.flatMap((r) => [r.threshold, r.change]).map((k) => [
            k,
            draft[k] === undefined ? data.rule[k] : Number(draft[k]),
          ]),
        ) as Record<NumberField, number>),
      }
    : null;
  const problems = rule ? demandProblems(rule) : {};
  const invalid = Object.keys(problems).length > 0;

  const change = (key: keyof DemandPricing, value: string | boolean) => {
    reset();
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!rule || invalid) return;
    void save({ garageId, rule })
      .unwrap()
      .then(() => setDraft({}))
      .catch(() => undefined);
  };

  const shown = (key: NumberField) =>
    draft[key] === undefined ? String(data?.rule[key] ?? '') : String(draft[key]);

  return (
    <Card component="form" onSubmit={submit} noValidate sx={{ maxWidth: 640 }}>
      <CardContent>
        <Typography variant="h6" component="h2">
          Demand pricing
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          The hourly rate moves with how full the garage is when a booking starts: right now for
          “now”, the occupancy forecast for that hour for later. Bookings keep the price they were
          quoted.
        </Typography>
        {data && rule ? (
          <>
            <Typography variant="body2" aria-label="Demand now" sx={{ mb: 1 }}>
              Right now: <strong>{Math.round(data.occupancyNow)}% full</strong> ·{' '}
              {tierLabel(data.now.tier)}
              {data.now.percent !== 0 &&
                ` (${data.now.percent > 0 ? '+' : ''}${data.now.percent}% on the hourly rate)`}
            </Typography>
            <FormControlLabel
              control={
                <Switch
                  checked={rule.enabled}
                  onChange={(e) => change('enabled', e.target.checked)}
                />
              }
              label="Move prices with demand"
            />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr 1fr', sm: '7rem 1fr 1fr' },
                gap: 2,
                alignItems: 'start',
                mt: 1,
              }}
            >
              {ROWS.map((r) => (
                <Box key={r.tier} sx={{ display: 'contents' }}>
                  <Typography
                    sx={{
                      gridColumn: { xs: '1 / -1', sm: 'auto' },
                      pt: { sm: 1 },
                      fontWeight: 600,
                    }}
                  >
                    {r.tier}
                  </Typography>
                  {[
                    { key: r.threshold, label: `${r.thresholdLabel} (% full)` },
                    { key: r.change, label: `${r.changeLabel} (%)` },
                  ].map((f) => (
                    <TextField
                      key={f.key}
                      label={`${r.tier}: ${f.label}`}
                      type="number"
                      size="small"
                      disabled={!rule.enabled}
                      value={shown(f.key)}
                      onChange={(e) => change(f.key, e.target.value)}
                      error={Boolean(problems[f.key])}
                      helperText={problems[f.key] ?? ' '}
                      slotProps={{
                        input: {
                          endAdornment: <InputAdornment position="end">%</InputAdornment>,
                        },
                        htmlInput: { min: 0, max: 100, step: 1 },
                      }}
                    />
                  ))}
                </Box>
              ))}
            </Box>
          </>
        ) : (
          <Skeleton height={160} />
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {messageOf(error)}
          </Alert>
        )}
        {isSuccess && (
          <Alert severity="success" sx={{ mt: 1 }}>
            Demand pricing saved.
          </Alert>
        )}
        <Button
          type="submit"
          variant="contained"
          sx={{ mt: 1 }}
          disabled={!rule || invalid || isLoading}
        >
          Save demand pricing
        </Button>
      </CardContent>
    </Card>
  );
}
