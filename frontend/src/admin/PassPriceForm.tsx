import {
  Alert,
  Button,
  Card,
  CardContent,
  InputAdornment,
  Skeleton,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useGetPassPriceQuery, useUpdatePassPriceMutation } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';

/** Admin: the price of a monthly pass at this garage. */
export function PassPriceForm({ garageId }: { garageId: number }) {
  const { data } = useGetPassPriceQuery(garageId);
  const [save, { isLoading, error, isSuccess, reset }] = useUpdatePassPriceMutation();
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? (data ? String(data.pricePaise / 100) : '');
  const rupeesValue = Number(value);
  const problem =
    Number.isFinite(rupeesValue) && rupeesValue >= 1 && rupeesValue <= 100_000
      ? null
      : '₹1 to ₹1,00,000';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (problem) return;
    void save({ garageId, pricePaise: Math.round(rupeesValue * 100) })
      .unwrap()
      .then(() => setDraft(null))
      .catch(() => undefined);
  };

  return (
    <Card component="form" onSubmit={submit} noValidate sx={{ maxWidth: 640 }}>
      <CardContent>
        <Typography variant="h6" component="h2">
          Monthly pass
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          GST included. A pass makes one car&apos;s bookings here free for a calendar month; passes
          already sold keep their price.
        </Typography>
        {data ? (
          <TextField
            label="Pass price"
            type="number"
            size="small"
            value={value}
            onChange={(e) => {
              reset();
              setDraft(e.target.value);
            }}
            error={problem !== null}
            helperText={problem ?? 'per month'}
            slotProps={{
              input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
              htmlInput: { min: 1, max: 100000, step: 1 },
            }}
          />
        ) : (
          <Skeleton height={56} width={200} />
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {messageOf(error)}
          </Alert>
        )}
        {isSuccess && (
          <Alert severity="success" sx={{ mt: 2 }}>
            Pass price saved.
          </Alert>
        )}
        <Button
          type="submit"
          variant="contained"
          sx={{ mt: 2, display: 'block' }}
          disabled={!data || problem !== null || isLoading}
        >
          Save pass price
        </Button>
      </CardContent>
    </Card>
  );
}
