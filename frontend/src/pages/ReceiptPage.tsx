import PrintIcon from '@mui/icons-material/Print';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import { Link, useParams } from 'react-router';
import { useGetReceiptQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { rupees, slotLabel } from '../format';

const METHOD_LABEL = {
  UPI: 'UPI',
  CARD: 'Card',
  WALLET: 'Wallet',
  PASS: 'monthly pass',
} as const;

/** A printable GST receipt. Printing hides the app bar (see AppLayout). */
export default function ReceiptPage() {
  const id = Number(useParams().id);
  const { data: receipt, error, isLoading } = useGetReceiptQuery(id, { skip: !id });

  if (isLoading) return <CircularProgress sx={{ m: 4 }} />;
  if (error || !receipt) {
    return (
      <Alert
        severity="error"
        action={
          <Button component={Link} to="/reservations">
            Back
          </Button>
        }
      >
        {error ? messageOf(error) : 'Receipt not found.'}
      </Alert>
    );
  }

  const base = receipt.totalPaise - receipt.gstPaise;
  const half = Math.floor(receipt.gstPaise / 2);
  const rows: [string, string][] = [
    ['Space', `${receipt.spaceCode} (${receipt.spaceType.toLowerCase()})`],
    ['Driver', `${receipt.driverName} · ${receipt.plate}`],
    ['Slot', `${slotLabel(receipt.startsAt, receipt.expiresAt)} (${receipt.minutes} min)`],
    [
      'Paid',
      `${new Date(receipt.paidAt).toLocaleString('en-IN')} by ${METHOD_LABEL[receipt.method]}`,
    ],
  ];
  const amounts: [string, number][] = [
    ['Parking charges', base],
    [`CGST ${receipt.gstPercent / 2}%`, half],
    [`SGST ${receipt.gstPercent / 2}%`, receipt.gstPaise - half],
  ];

  return (
    <Stack spacing={2} sx={{ maxWidth: 560 }}>
      <Box sx={{ display: 'flex', gap: 1, displayPrint: 'none' }}>
        <Button component={Link} to="/reservations">
          Back to reservations
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => window.print()}>
          Print
        </Button>
      </Box>
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Box>
                <Typography variant="h1" component="h1">
                  Receipt
                </Typography>
                <Typography color="text.secondary">
                  ParkPulse · {receipt.garageName}, {receipt.garageCity}
                </Typography>
              </Box>
              <Box sx={{ textAlign: 'right' }}>
                <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  {receipt.receiptNumber}
                </Typography>
                {receipt.paymentStatus === 'REFUNDED' && (
                  <Chip size="small" color="warning" label="Refunded" sx={{ mt: 0.5 }} />
                )}
              </Box>
            </Box>
            <Divider />
            {rows.map(([label, value]) => (
              <Box key={label} sx={{ display: 'flex', gap: 2 }}>
                <Typography color="text.secondary" sx={{ width: 72, flexShrink: 0 }}>
                  {label}
                </Typography>
                <Typography>{value}</Typography>
              </Box>
            ))}
            <Divider />
            {amounts.map(([label, paise]) => (
              <Box key={label} sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography color="text.secondary">{label}</Typography>
                <Typography sx={{ fontVariantNumeric: 'tabular-nums' }}>{rupees(paise)}</Typography>
              </Box>
            ))}
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography sx={{ fontWeight: 700 }}>Total</Typography>
              <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {rupees(receipt.totalPaise)}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">
              A demo receipt from a portfolio project: no payment was taken.
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
