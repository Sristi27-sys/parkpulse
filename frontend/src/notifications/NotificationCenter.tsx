import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import LocalParkingIcon from '@mui/icons-material/LocalParking';
import NotificationsIcon from '@mui/icons-material/Notifications';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import {
  Alert,
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Popover,
  Snackbar,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  parkpulseApi,
  useGetNotificationsQuery,
  useMarkNotificationsReadMutation,
} from '../api/parkpulseApi';
import type { AppNotification, NotificationKind, SpaceUpdate } from '../api/types';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { useSession } from '../auth/useSession';
import { demoBackend } from '../demo/demoBackend';
import { since } from '../format';
import { useNow } from '../hooks/useNow';
import { subscribeTopic, USER_QUEUE } from '../live/stompClient';
import {
  browserAlertsBlocked,
  browserAlertsOn,
  browserAlertsSupported,
  setBrowserAlerts,
  showBrowserAlert,
} from './browserAlerts';
import { PushAlertsSwitch } from './PushAlertsSwitch';
import { pushSupported, unsubscribeFromPush } from './pushAlerts';
import { freedAlert, localAlertsRead, spaceFreed, watchRemoved } from './watchSlice';

const icons: Record<NotificationKind, ReactElement> = {
  HELD: <LocalParkingIcon color="primary" />,
  EXPIRING: <AccessTimeIcon color="warning" />,
  EXPIRED: <EventBusyIcon color="error" />,
  MOVED: <SwapHorizIcon color="info" />,
  FREE: <CheckCircleOutlinedIcon color="success" />,
};

const severity = (kind: NotificationKind) =>
  kind === 'EXPIRED'
    ? 'error'
    : kind === 'EXPIRING'
      ? 'warning'
      : kind === 'FREE'
        ? 'success'
        : 'info';

/**
 * The bell in the app bar. It listens for the signed-in user's booking alerts (STOMP user queue,
 * or the demo backend) and for watched spaces freeing up, shows each as a toast (and as a browser
 * notification when the tab is in the background), and lists them in a menu.
 */
export function NotificationCenter() {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((s) => s.connection.mode);
  const session = useSession();
  const userId = session?.user.id;
  const { data: serverAlerts } = useGetNotificationsQuery(undefined, { skip: !session });
  const [markServerRead] = useMarkNotificationsReadMutation();
  const localAlerts = useAppSelector((s) => s.watch.alerts);
  const watches = useAppSelector((s) => s.watch.watches);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [toast, setToast] = useState<AppNotification | null>(null);

  const announce = useCallback((alert: AppNotification) => {
    setToast(alert);
    showBrowserAlert(
      alert.title,
      alert.body,
      `parkpulse-${alert.kind}-${alert.reservationId ?? ''}`,
    );
  }, []);

  // Signed out: stop this device's push alerts. The push service then answers 410 for it, and the
  // API forgets the subscription on its next delivery.
  const signedIn = session !== null;
  useEffect(() => {
    if (!signedIn && pushSupported()) void unsubscribeFromPush().catch(() => undefined);
  }, [signedIn]);

  // The signed-in user's booking alerts.
  useEffect(() => {
    if (userId === undefined) return undefined;
    const receive = (alert: AppNotification) => {
      dispatch(
        parkpulseApi.util.updateQueryData('getNotifications', undefined, (draft) => {
          if (!draft.some((n) => n.id === alert.id)) draft.unshift(alert);
        }),
      );
      // The booking itself changed too (held, moved or expired).
      dispatch(parkpulseApi.util.invalidateTags(['Reservations']));
      announce(alert);
    };
    if (mode === 'live')
      return subscribeTopic(USER_QUEUE, (body) => receive(body as AppNotification));
    if (mode === 'demo') {
      return demoBackend.onNotification((owner, alert) => {
        if (owner === userId) receive(alert);
      });
    }
    return undefined;
  }, [mode, userId, dispatch, announce]);

  // Watched spaces: listen to their levels, whichever page is open.
  useEffect(() => {
    if (watches.length === 0) return undefined;
    const check = (update: SpaceUpdate) => {
      if (update.status !== 'FREE') return;
      const watch = watches.find((w) => w.spaceId === update.spaceId);
      if (!watch) return;
      dispatch(spaceFreed({ spaceId: watch.spaceId, at: update.at }));
      announce(freedAlert(watch, update.at));
    };
    if (mode === 'live') {
      const levels = [...new Set(watches.map((w) => w.levelId))];
      const stops = levels.map((levelId) =>
        subscribeTopic(`/topic/levels/${levelId}/spaces`, (body) => check(body as SpaceUpdate)),
      );
      return () => stops.forEach((stop) => stop());
    }
    if (mode === 'demo') return demoBackend.onSpaceUpdate((_, update) => check(update));
    return undefined;
  }, [mode, watches, dispatch, announce]);

  const alerts = useMemo(
    () =>
      [...(session ? (serverAlerts ?? []) : []), ...localAlerts].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    [session, serverAlerts, localAlerts],
  );
  const unread = alerts.filter((a) => !a.read).length;

  const markAllRead = () => {
    dispatch(localAlertsRead());
    if (session && serverAlerts?.some((a) => !a.read)) void markServerRead();
  };

  return (
    <>
      <Tooltip title="Alerts">
        <IconButton
          color="inherit"
          // The name includes the badge's visible text ("9+" past nine) for speech-input users.
          aria-label={unread > 0 ? `Alerts, ${unread > 9 ? '9+' : unread} unread` : 'Alerts'}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          {/* No badge at zero: MUI keeps an invisible "0" in the page, which would not match the name. */}
          {unread > 0 ? (
            <Badge badgeContent={unread} color="error" max={9}>
              <NotificationsIcon />
            </Badge>
          ) : (
            <NotificationsIcon />
          )}
        </IconButton>
      </Tooltip>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ width: 360, maxWidth: 'calc(100vw - 32px)' }} role="region" aria-label="Alerts">
          <Stack direction="row" sx={{ alignItems: 'center', px: 2, pt: 1.5, pb: 1 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, flexGrow: 1 }}>
              Alerts
            </Typography>
            <Button size="small" onClick={markAllRead} disabled={unread === 0}>
              Mark all read
            </Button>
          </Stack>
          <BrowserAlertsSwitch />
          <PushAlertsSwitch />
          <Divider />
          <AlertList alerts={alerts} />
          {watches.length > 0 && (
            <>
              <Divider />
              <Box sx={{ px: 2, py: 1.5 }}>
                <Typography variant="caption" color="text.secondary">
                  Watching for a free space
                </Typography>
                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 0.5 }}>
                  {watches.map((w) => (
                    <Chip
                      key={w.spaceId}
                      label={w.code}
                      size="small"
                      onDelete={() => dispatch(watchRemoved(w.spaceId))}
                      aria-label={`Watching ${w.code}`}
                    />
                  ))}
                </Stack>
              </Box>
            </>
          )}
          {!session && (
            <>
              <Divider />
              <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5 }}>
                Sign in to get alerts about your bookings: when the hold starts, ends soon, expires
                or moves to another space.
              </Typography>
            </>
          )}
        </Box>
      </Popover>
      <Snackbar
        open={toast !== null}
        autoHideDuration={8000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {toast ? (
          <Alert
            severity={severity(toast.kind)}
            variant="filled"
            icon={false}
            onClose={() => setToast(null)}
            sx={{ maxWidth: 420 }}
          >
            <strong>{toast.title}</strong>
            <br />
            {toast.body}
          </Alert>
        ) : undefined}
      </Snackbar>
    </>
  );
}

function AlertList({ alerts }: { alerts: AppNotification[] }) {
  const now = useNow(30_000);
  if (alerts.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 3, textAlign: 'center' }}>
        No alerts yet. Tap a taken space on the live map to hear when it frees up.
      </Typography>
    );
  }
  return (
    <List dense sx={{ maxHeight: 360, overflowY: 'auto', py: 0 }}>
      {alerts.map((a) => (
        <ListItem
          key={a.id}
          alignItems="flex-start"
          sx={{ bgcolor: a.read ? undefined : 'action.hover' }}
        >
          <ListItemIcon sx={{ minWidth: 36, mt: 0.5 }}>{icons[a.kind]}</ListItemIcon>
          <ListItemText
            primary={a.title}
            secondary={
              <>
                {a.body}
                <Typography component="span" variant="caption" sx={{ display: 'block' }}>
                  {since(a.createdAt, now)}
                </Typography>
              </>
            }
            slotProps={{ primary: { sx: { fontWeight: a.read ? 400 : 700 } } }}
          />
        </ListItem>
      ))}
    </List>
  );
}

function BrowserAlertsSwitch() {
  const [on, setOn] = useState(browserAlertsOn);
  const supported = browserAlertsSupported();
  const blocked = browserAlertsBlocked();
  return (
    <Box sx={{ px: 2, pb: 1 }}>
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={on}
            disabled={!supported || blocked}
            onChange={(_, value) => void setBrowserAlerts(value).then(setOn)}
          />
        }
        label={<Typography variant="body2">Browser alerts while this tab is hidden</Typography>}
      />
      {(!supported || blocked) && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {supported
            ? 'Blocked for this site: allow notifications in the browser’s site settings.'
            : 'This browser cannot show alerts.'}
        </Typography>
      )}
    </Box>
  );
}
