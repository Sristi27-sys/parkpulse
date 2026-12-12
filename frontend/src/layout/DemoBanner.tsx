import { Alert } from '@mui/material';
import { useAppSelector } from '../app/hooks';
import { API_URL } from '../config';

/** Shown while the app runs on demo data, so nobody mistakes it for the live garage. */
export function DemoBanner() {
  const mode = useAppSelector((s) => s.connection.mode);
  if (mode !== 'demo') return null;
  return (
    <Alert
      severity="info"
      variant="filled"
      sx={{ borderRadius: 0, justifyContent: 'center' }}
      role="status"
    >
      {API_URL
        ? 'Demo data – live API is waking up. The free server sleeps when idle; this page switches to live data by itself (retrying every 20 s).'
        : 'Demo data – no live API is configured for this build.'}
    </Alert>
  );
}
