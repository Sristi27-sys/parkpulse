import {
  Alert,
  Box,
  Card,
  CardContent,
  FormControlLabel,
  Skeleton,
  Slider,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useGetSimulatorQuery, useUpdateSimulatorMutation } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { useAppSelector } from '../app/hooks';
import { useSession } from '../auth/useSession';

const MARKS = [0.2, 2, 5, 10, 20].map((value) => ({ value, label: `${value}/s` }));

export default function SimulatorPage() {
  const mode = useAppSelector((s) => s.connection.mode);
  const { data: settings, error: loadError } = useGetSimulatorQuery();
  const [update, { error: saveError }] = useUpdateSimulatorMutation();
  const [draftRate, setDraftRate] = useState<number | null>(null);
  const session = useSession();
  // The live simulator is shared by every visitor, so only an admin may change it. The demo
  // simulator runs in this browser only, so anyone can.
  const canChange = mode === 'demo' || session?.user.role === 'ADMIN';

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h1">Sensor simulator</Typography>
        <Typography color="text.secondary">
          A built-in simulator stands in for real parking sensors. It favours the morning and
          evening rush (Asia/Kolkata time), only parks cars in free spaces, and lets reserved cars
          arrive for their reservations.
        </Typography>
      </Box>

      {mode === 'demo' && (
        <Alert severity="info">
          Demo mode: these controls drive the simulator running in your browser. On the live API
          they control the server’s simulator for everyone.
        </Alert>
      )}
      {mode === 'live' && !canChange && (
        <Alert severity="info">
          The live simulator is shared by everyone, so only an admin can change it.
          {session ? ' Your account is not an admin.' : ' Sign in as the admin to change it.'}
        </Alert>
      )}
      {(loadError ?? saveError) && (
        <Alert severity="error">{messageOf(loadError ?? saveError)}</Alert>
      )}

      <Card sx={{ maxWidth: 640 }}>
        <CardContent>
          {settings ? (
            <Stack spacing={3}>
              <FormControlLabel
                control={
                  <Switch
                    checked={settings.enabled}
                    disabled={!canChange}
                    onChange={(e) => void update({ ...settings, enabled: e.target.checked })}
                  />
                }
                label={settings.enabled ? 'Running' : 'Paused'}
              />
              <Box sx={{ px: 1 }}>
                <Typography id="rate-label" gutterBottom>
                  Speed: {(draftRate ?? settings.eventsPerSecond).toFixed(1)} events per second
                </Typography>
                <Slider
                  aria-labelledby="rate-label"
                  min={0.2}
                  max={20}
                  step={0.2}
                  marks={MARKS}
                  value={draftRate ?? settings.eventsPerSecond}
                  onChange={(_, value) => setDraftRate(value as number)}
                  onChangeCommitted={(_, value) => {
                    setDraftRate(null);
                    void update({ ...settings, eventsPerSecond: value as number });
                  }}
                  disabled={!settings.enabled || !canChange}
                  valueLabelDisplay="auto"
                />
              </Box>
            </Stack>
          ) : (
            <Skeleton height={120} />
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
