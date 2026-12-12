import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { Reservation } from '../api/types';
import { slotLabel } from '../format';
import { checkInUrl, formatCode } from './checkInUrl';

interface PassDialogProps {
  reservation: Reservation | null;
  onClose: () => void;
}

/** The QR pass: show it at the garage entrance, or scan it with any phone camera. */
export function PassDialog({ reservation, onClose }: PassDialogProps) {
  return (
    <Dialog open={reservation !== null} onClose={onClose} fullWidth maxWidth="xs">
      {reservation && <Pass reservation={reservation} onClose={onClose} />}
    </Dialog>
  );
}

function Pass({ reservation: r, onClose }: { reservation: Reservation; onClose: () => void }) {
  const url = checkInUrl(r.checkInCode);
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(
      (markup) => {
        if (!cancelled) setSvg(markup);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <>
      <DialogTitle>Parking pass · {r.spaceCode}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ alignItems: 'center', textAlign: 'center' }}>
          <Box
            sx={{ width: 220, height: 220, bgcolor: '#fff', p: 1, borderRadius: 1 }}
            aria-label="QR code for checking in"
            role="img"
          >
            {svg && (
              // An <img> of the SVG, not injected markup.
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                alt=""
                width={204}
                height={204}
              />
            )}
          </Box>
          <Typography
            variant="h5"
            component="p"
            sx={{ fontFamily: 'monospace', letterSpacing: 2, fontWeight: 700 }}
            aria-label="Check-in code"
          >
            {formatCode(r.checkInCode)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {r.plate} · {slotLabel(r.startsAt, r.expiresAt)}
          </Typography>
          <Typography variant="body2">
            At the entrance, scan this code or type it on the check-in page. Keep it to yourself: it
            works like a ticket.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button href={url} target="_blank" rel="noopener">
          Open check-in page
        </Button>
        <Button onClick={onClose} variant="contained">
          Done
        </Button>
      </DialogActions>
    </>
  );
}
