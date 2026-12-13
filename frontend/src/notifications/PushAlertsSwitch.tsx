import { Box, FormControlLabel, Switch, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import {
  useDeletePushSubscriptionMutation,
  useLazyGetPushKeyQuery,
  useSavePushSubscriptionMutation,
} from '../api/parkpulseApi';
import { useAppSelector } from '../app/hooks';
import { useSession } from '../auth/useSession';
import {
  currentPushSubscription,
  pushBlocked,
  pushSupported,
  subscribeToPush,
  unsubscribeFromPush,
} from './pushAlerts';

/**
 * "Push alerts on this device": Web Push for the signed-in user's booking alerts, delivered by the
 * browser's push service even when ParkPulse is closed. Live API only: the demo backend lives in
 * the tab, so it has nothing to push from.
 */
export function PushAlertsSwitch() {
  const mode = useAppSelector((s) => s.connection.mode);
  const session = useSession();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [getKey] = useLazyGetPushKeyQuery();
  const [save] = useSavePushSubscriptionMutation();
  const [remove] = useDeletePushSubscriptionMutation();

  const supported = pushSupported();
  useEffect(() => {
    let active = true;
    if (supported)
      void currentPushSubscription()
        .then((s) => active && setOn(s !== null))
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [supported]);

  const live = mode === 'live';
  const reason = !supported
    ? 'This browser can’t receive push alerts. On an iPhone, add ParkPulse to the Home Screen first.'
    : pushBlocked()
      ? 'Blocked for this site: allow notifications in the browser’s site settings.'
      : !live
        ? 'Needs the live API: the demo runs only inside this tab.'
        : !session
          ? 'Sign in to get push alerts about your bookings.'
          : null;

  const toggle = async (value: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      if (value) {
        const { publicKey } = await getKey(undefined, true).unwrap();
        const subscription = await subscribeToPush(publicKey);
        await save(subscription).unwrap();
        setOn(true);
      } else {
        const endpoint = await unsubscribeFromPush();
        setOn(false);
        if (endpoint) await remove(endpoint).unwrap();
      }
    } catch {
      setFailed(true);
      setOn((await currentPushSubscription().catch(() => null)) !== null && value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ px: 2, pb: 1 }}>
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={on && reason === null}
            disabled={busy || reason !== null}
            onChange={(_, value) => void toggle(value)}
          />
        }
        label={
          <Typography variant="body2">
            Push alerts on this device, even with ParkPulse closed
          </Typography>
        }
      />
      {(reason || failed) && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {failed ? 'Couldn’t change push alerts. Please try again.' : reason}
        </Typography>
      )}
    </Box>
  );
}
