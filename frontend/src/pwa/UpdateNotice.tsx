import { Button, Snackbar } from '@mui/material';
import { useEffect, useState } from 'react';
import { newReleaseAvailable } from './updateCheck';

const FIVE_MINUTES = 5 * 60_000;

interface UpdateNoticeProps {
  /** Only production builds have hashed file names to compare. */
  enabled?: boolean;
  intervalMs?: number;
}

/**
 * A tab can stay open for days and never load a new release by itself. This checks every few
 * minutes, and whenever the tab comes back into view, and offers a reload when one is out.
 */
export function UpdateNotice({
  enabled = import.meta.env.PROD,
  intervalMs = FIVE_MINUTES,
}: UpdateNoticeProps) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!enabled || available) return;
    const indexUrl = `${import.meta.env.BASE_URL}index.html`;
    let cancelled = false;
    const check = () => {
      void newReleaseAvailable(indexUrl).then((found) => {
        if (found && !cancelled) setAvailable(true);
      });
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    const timer = window.setInterval(check, intervalMs);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, available, intervalMs]);

  return (
    <Snackbar
      open={available}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      message="A new version of ParkPulse is out."
      action={
        <Button color="inherit" size="small" onClick={() => window.location.reload()}>
          Reload
        </Button>
      }
    />
  );
}
