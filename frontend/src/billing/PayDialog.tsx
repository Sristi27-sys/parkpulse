import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { usePayMutation } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import type { PaymentMethod, Reservation } from '../api/types';
import { rupees, slotLabel } from '../format';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' },
  { value: 'WALLET', label: 'Wallet' },
];

interface PayDialogProps {
  reservation: Reservation | null;
  onClose: () => void;
  onPaid: (reservation: Reservation) => void;
}

/**
 * A simulated checkout. It only records which method was picked: there are deliberately no card,
 * UPI or wallet fields, and nothing is sent to a payment provider.
 */
export function PayDialog({ reservation, onClose, onPaid }: PayDialogProps) {
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [pay, { isLoading, error, reset }] = usePayMutation();

  const close = () => {
    reset();
    onClose();
  };

  const submit = async () => {
    if (!reservation) return;
    const result = await pay({ id: reservation.id, method });
    if ('data' in result && result.data) onPaid(result.data);
  };

  return (
    <Dialog open={reservation !== null} onClose={close} fullWidth maxWidth="xs">
      {reservation && (
        <>
          <DialogTitle>Pay {rupees(reservation.amountPaise)}</DialogTitle>
          <DialogContent>
            <Stack spacing={2}>
              <Alert severity="info">
                Demo checkout: no money moves and no payment details are asked for. Pick a method to
                get a receipt.
              </Alert>
              <Typography variant="body2" color="text.secondary">
                {reservation.spaceCode} · {reservation.plate} ·{' '}
                {slotLabel(reservation.startsAt, reservation.expiresAt)} · GST included
              </Typography>
              <RadioGroup
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                aria-label="Payment method"
                row
              >
                {METHODS.map((m) => (
                  <FormControlLabel
                    key={m.value}
                    value={m.value}
                    control={<Radio />}
                    label={m.label}
                  />
                ))}
              </RadioGroup>
              {error && <Alert severity="error">{messageOf(error)}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={close}>Cancel</Button>
            <Button variant="contained" loading={isLoading} onClick={() => void submit()}>
              Pay {rupees(reservation.amountPaise)}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
