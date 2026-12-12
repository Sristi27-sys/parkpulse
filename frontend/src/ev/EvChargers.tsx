import EvStationIcon from '@mui/icons-material/EvStation';
import {
  Box,
  Card,
  CardContent,
  Chip,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Typography,
} from '@mui/material';
import type { Space } from '../api/types';
import { useNow } from '../hooks/useNow';
import { chargerLabel, chargerStatus, CHARGER_KW, type ChargerState } from './charging';

const chipColor: Record<ChargerState, 'success' | 'warning' | 'info' | 'default'> = {
  available: 'success',
  reserved: 'warning',
  charging: 'info',
  charged: 'default',
};

/** The EV bays on the level on screen, with each charging session's progress. */
export function EvChargers({ spaces }: { spaces: Space[] }) {
  const now = useNow(30_000);
  const bays = spaces
    .filter((s) => s.type === 'EV')
    .map((space) => ({ space, status: chargerStatus(space, now)! }));
  if (bays.length === 0) return null;
  const available = bays.filter((b) => b.status.state === 'available').length;
  return (
    <Card>
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <EvStationIcon color="primary" />
          <Typography variant="h6" component="h2" sx={{ flexGrow: 1 }}>
            EV chargers
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {available} of {bays.length} free · {CHARGER_KW} kW
          </Typography>
        </Box>
        <List dense aria-label="EV chargers">
          {bays.map(({ space, status }) => (
            <ListItem key={space.id} disableGutters>
              <ListItemText
                primary={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 64 }}>
                      {space.code}
                    </Typography>
                    <Chip
                      size="small"
                      color={chipColor[status.state]}
                      variant={status.state === 'charging' ? 'filled' : 'outlined'}
                      label={chargerLabel(status)}
                    />
                  </Box>
                }
                secondary={
                  status.session && (
                    <Box component="span" sx={{ display: 'block', mt: 0.5 }}>
                      <LinearProgress
                        variant="determinate"
                        value={status.session.percent}
                        sx={{ height: 6, borderRadius: 3 }}
                        aria-label={`${space.code} battery`}
                      />
                      <Typography component="span" variant="caption">
                        {status.session.kwhDelivered} kWh delivered of a {status.session.batteryKwh}{' '}
                        kWh battery
                      </Typography>
                    </Box>
                  )
                }
              />
            </ListItem>
          ))}
        </List>
      </CardContent>
    </Card>
  );
}
