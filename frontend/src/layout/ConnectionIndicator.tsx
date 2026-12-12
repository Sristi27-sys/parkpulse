import { Box, Chip, Tooltip } from '@mui/material';
import { useAppSelector } from '../app/hooks';
import { indicatorState, type IndicatorState } from '../connection/connectionSlice';

const LOOK: Record<IndicatorState, { label: string; color: string; hint: string; pulse: boolean }> =
  {
    live: {
      label: 'Live',
      color: '#43a047',
      hint: 'Connected to the live API over WebSocket',
      pulse: true,
    },
    reconnecting: {
      label: 'Reconnecting',
      color: '#ffa726',
      hint: 'Lost the WebSocket; reconnecting…',
      pulse: true,
    },
    connecting: {
      label: 'Connecting',
      color: '#90a4ae',
      hint: 'Contacting the live API…',
      pulse: true,
    },
    demo: {
      label: 'Demo',
      color: '#ab47bc',
      hint: 'Showing demo data in your browser',
      pulse: false,
    },
  };

export function ConnectionIndicator() {
  const state = useAppSelector((s) => indicatorState(s.connection));
  const look = LOOK[state];
  return (
    <Tooltip title={look.hint}>
      <Chip
        size="small"
        variant="outlined"
        aria-label={`Connection: ${look.label}`}
        label={look.label}
        icon={
          <Box
            component="span"
            sx={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              bgcolor: look.color,
              ml: '8px !important',
              animation: look.pulse ? 'pp-pulse 1.6s ease-in-out infinite' : 'none',
              '@keyframes pp-pulse': { '50%': { opacity: 0.35 } },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
        }
        sx={{ color: 'inherit', borderColor: 'rgba(255,255,255,0.5)' }}
      />
    </Tooltip>
  );
}
