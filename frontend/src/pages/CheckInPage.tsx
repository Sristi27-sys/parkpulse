import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  useCheckInMutation,
  useGetByCheckInCodeQuery,
  useLazyGetReservationsQuery,
} from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { codeFromScan, formatCode } from '../checkin/checkInUrl';
import { QrScanner } from '../checkin/QrScanner';
import { canScan } from '../checkin/scanSupport';
import { slotLabel } from '../format';
import { RouteDialog } from '../map/RouteDialog';
import { bookingToCheckIn } from '../ocr/bookingToCheckIn';
import { PlateScanButton } from '../ocr/PlateScanButton';

/**
 * For a driver without the pass to hand: read the car's plate and find its booking for now.
 */
function PlateCheckIn({ onCode }: { onCode: (code: string) => void }) {
  const [find, { isFetching }] = useLazyGetReservationsQuery();
  const [missing, setMissing] = useState<string | null>(null);

  const lookUp = async (plate: string) => {
    setMissing(null);
    const result = await find(plate);
    const booking = bookingToCheckIn(result.data ?? [], Date.now());
    if (booking) onCode(booking.checkInCode);
    else
      setMissing(result.error ? messageOf(result.error) : `No booking to check in for ${plate}.`);
  };

  return (
    <Box>
      <Typography variant="body2" color="text.secondary">
        No pass to hand? Read the car&apos;s number plate instead.
      </Typography>
      <PlateScanButton
        variant="button"
        label={isFetching ? 'Finding the booking…' : 'Scan number plate'}
        onPlate={(plate) => void lookUp(plate)}
      />
      {missing && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {missing}
        </Alert>
      )}
    </Box>
  );
}

/**
 * What the entrance kiosk (or the driver's phone, from the QR link) shows: find the reservation by
 * its pass code and check the car in.
 */
export default function CheckInPage() {
  const [params, setParams] = useSearchParams();
  const code = codeFromScan(params.get('code') ?? '');
  const [input, setInput] = useState(code ? formatCode(code) : '');
  const [inputError, setInputError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const applyCode = (value: string) => {
    const found = codeFromScan(value);
    if (!found) {
      setInputError('8 letters and digits, as printed on the pass');
      return;
    }
    setInputError(null);
    setInput(formatCode(found));
    setScanning(false);
    setParams({ code: found });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    applyCode(input);
  };

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 560 }}>
      <Box>
        <Typography variant="h1">Check in</Typography>
        <Typography color="text.secondary">
          Scan the QR code on your parking pass, type its code, or scan the car's number plate.
        </Typography>
      </Box>

      <Box component="form" onSubmit={submit} sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          label="Pass code"
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          error={Boolean(inputError)}
          helperText={inputError ?? 'e.g. ABCD-2345'}
          size="small"
          sx={{ flex: 1, minWidth: 200 }}
          slotProps={{ htmlInput: { autoCapitalize: 'characters', spellCheck: false } }}
        />
        <Button type="submit" variant="contained">
          Find
        </Button>
        {canScan() && !scanning && (
          <Button startIcon={<QrCodeScannerIcon />} onClick={() => setScanning(true)}>
            Scan
          </Button>
        )}
      </Box>

      <PlateCheckIn onCode={applyCode} />

      {scanning && <QrScanner onCode={applyCode} onCancel={() => setScanning(false)} />}
      {code && <PassCheckIn key={code} code={code} />}
    </Stack>
  );
}

function PassCheckIn({ code }: { code: string }) {
  const { data: r, error, isFetching } = useGetByCheckInCodeQuery(code);
  const [checkIn, result] = useCheckInMutation();
  const [routing, setRouting] = useState(false);

  if (isFetching && !r) return <CircularProgress size={28} />;
  if (error) return <Alert severity="error">{messageOf(error)}</Alert>;
  if (!r) return null;

  const done = result.data ?? (r.status === 'FULFILLED' ? r : null);
  const canCheckIn = r.status === 'ACTIVE' || r.status === 'SCHEDULED';

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Typography variant="h2" component="h2">
              {(done ?? r).spaceCode}
            </Typography>
            <Chip size="small" label={(done ?? r).status} />
          </Box>
          <Typography color="text.secondary">
            {r.driverName} · {r.plate} · {slotLabel(r.startsAt, r.expiresAt)}
          </Typography>
          {done ? (
            <>
              <Alert
                severity="success"
                action={
                  <Button color="inherit" size="small" onClick={() => setRouting(true)}>
                    Show the way
                  </Button>
                }
              >
                Checked in. Welcome! Park in {done.spaceCode}
                {done.movedFromCode && ` (moved from ${done.movedFromCode})`}.
              </Alert>
              <RouteDialog target={routing ? done : null} onClose={() => setRouting(false)} />
            </>
          ) : (
            <>
              {result.error && <Alert severity="error">{messageOf(result.error)}</Alert>}
              {canCheckIn ? (
                <Box>
                  <Button
                    variant="contained"
                    size="large"
                    loading={result.isLoading}
                    onClick={() => void checkIn(code)}
                  >
                    Check in
                  </Button>
                </Box>
              ) : (
                <Alert severity="info">
                  This reservation is {r.status.toLowerCase()}, so its pass no longer works.
                </Alert>
              )}
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
