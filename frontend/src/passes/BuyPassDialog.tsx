import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useBuyPassMutation, useGetPassPriceQuery } from '../api/parkpulseApi';
import { messageOf, problemOf } from '../api/problem';
import type { CheckoutMethod, MonthlyPass } from '../api/types';
import { monthLabel, shiftMonth } from '../admin/months';
import { METHODS } from '../billing/methods';
import { garageDate } from '../demo/time';
import { rupees } from '../format';
import { useGarage } from '../garage/useGarage';
import { PlateScanButton } from '../ocr/PlateScanButton';
import { readPlate } from '../reservations/plateStorage';
import { PLATE_PATTERN } from '../reservations/validation';

interface BuyPassDialogProps {
  open: boolean;
  onClose: () => void;
  onBought: (pass: MonthlyPass) => void;
}

/** Buy a month of free bookings for one car at one garage (simulated checkout). */
export function BuyPassDialog({ open, onClose, onBought }: BuyPassDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      {open && <BuyPassForm onClose={onClose} onBought={onBought} />}
    </Dialog>
  );
}

function BuyPassForm({ onClose, onBought }: Omit<BuyPassDialogProps, 'open'>) {
  const { garageId: current, garages } = useGarage();
  const thisMonth = garageDate(new Date()).slice(0, 7);
  const [garageId, setGarageId] = useState(current);
  const [plate, setPlate] = useState(readPlate());
  const [month, setMonth] = useState(thisMonth);
  const [method, setMethod] = useState<CheckoutMethod>('UPI');
  const [plateError, setPlateError] = useState<string | null>(null);
  const { data: price } = useGetPassPriceQuery(garageId);
  const [buy, { isLoading, error }] = useBuyPassMutation();
  const fieldErrors = problemOf(error)?.errors;

  const submit = async () => {
    if (!PLATE_PATTERN.test(plate)) {
      setPlateError('4–16 letters, digits, spaces or hyphens');
      return;
    }
    setPlateError(null);
    const result = await buy({ garageId, plate, month, method });
    if ('data' in result && result.data) onBought(result.data);
  };

  return (
    <>
      <DialogTitle>Buy a monthly pass</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Every booking for this car at this garage in the month is free. Demo checkout: no money
            moves.
          </Typography>
          <TextField
            select
            label="Garage"
            value={garageId}
            onChange={(e) => setGarageId(Number(e.target.value))}
          >
            {garages.map((g) => (
              <MenuItem key={g.id} value={g.id}>
                {g.name}, {g.city}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Number plate"
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
            error={Boolean(plateError)}
            helperText={plateError}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <PlateScanButton onPlate={setPlate} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <RadioGroup
            row
            aria-label="Month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            {[thisMonth, shiftMonth(thisMonth, 1)].map((m) => (
              <FormControlLabel key={m} value={m} control={<Radio />} label={monthLabel(m)} />
            ))}
          </RadioGroup>
          <RadioGroup
            row
            aria-label="Payment method"
            value={method}
            onChange={(e) => setMethod(e.target.value as CheckoutMethod)}
          >
            {METHODS.map((m) => (
              <FormControlLabel key={m.value} value={m.value} control={<Radio />} label={m.label} />
            ))}
          </RadioGroup>
          {error && (
            <Alert severity="error">
              {fieldErrors?.length
                ? fieldErrors.map((e) => `${e.field}: ${e.message}`).join('; ')
                : messageOf(error)}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          loading={isLoading}
          disabled={!price}
          onClick={() => void submit()}
        >
          {price ? `Pay ${rupees(price.pricePaise)}` : 'Pay'}
        </Button>
      </DialogActions>
    </>
  );
}
