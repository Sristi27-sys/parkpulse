import { createTheme, type PaletteMode } from '@mui/material/styles';
import type { SpaceStatus } from './api/types';

/** Space colours: green free, red occupied, amber reserved. Tuned per mode for contrast. */
export const statusColors: Record<PaletteMode, Record<SpaceStatus, string>> = {
  light: { FREE: '#2e7d32', OCCUPIED: '#c62828', RESERVED: '#ef8f00' },
  dark: { FREE: '#43a047', OCCUPIED: '#e53935', RESERVED: '#ffa726' },
};

export const statusLabels: Record<SpaceStatus, string> = {
  FREE: 'Free',
  OCCUPIED: 'Occupied',
  RESERVED: 'Reserved',
};

export function makeTheme(mode: PaletteMode) {
  return createTheme({
    palette: {
      mode,
      primary: { main: mode === 'light' ? '#1565c0' : '#64b5f6' },
      // MUI's light info blue (#0288d1) gives white text 3.85:1; this one gives 4.86:1 (WCAG AA).
      ...(mode === 'light' && { info: { main: '#0277bd' } }),
      // Filled chips, alerts and buttons pick black text wherever white would be under 4.5:1.
      contrastThreshold: 4.5,
      background:
        mode === 'light'
          ? { default: '#f5f7fa', paper: '#ffffff' }
          : { default: '#0f1419', paper: '#182028' },
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      h1: { fontSize: '1.75rem', fontWeight: 700 },
      h2: { fontSize: '1.35rem', fontWeight: 650 },
    },
    components: {
      MuiCard: { defaultProps: { variant: 'outlined' } },
      MuiButton: { defaultProps: { disableElevation: true } },
    },
  });
}
