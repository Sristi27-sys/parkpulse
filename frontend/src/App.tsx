import {
  Box,
  CircularProgress,
  CssBaseline,
  ThemeProvider,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Route, Routes } from 'react-router';
import { useAppSelector } from './app/hooks';
import { useConnectionManager } from './connection/useConnectionManager';
import { AppLayout } from './layout/AppLayout';
import {
  ColorModeContext,
  readColorMode,
  saveColorMode,
  type ColorModePreference,
} from './layout/colorMode';
import LiveMapPage from './pages/LiveMapPage';
import { makeTheme } from './theme';

// The map is the landing page; the rest load on first visit (Recharts is the heaviest).
const ReservationsPage = lazy(() => import('./pages/ReservationsPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const SimulatorPage = lazy(() => import('./pages/SimulatorPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ReceiptPage = lazy(() => import('./pages/ReceiptPage'));
const CheckInPage = lazy(() => import('./pages/CheckInPage'));
const GaragesPage = lazy(() => import('./pages/GaragesPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

export default function App() {
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const [mode, setModeState] = useState<ColorModePreference>(readColorMode);
  const colorMode = useMemo(
    () => ({
      mode,
      setMode: (next: ColorModePreference) => {
        saveColorMode(next);
        setModeState(next);
      },
    }),
    [mode],
  );
  const paletteMode = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
  const theme = useMemo(() => makeTheme(paletteMode), [paletteMode]);
  return (
    <ColorModeContext value={colorMode}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <ConnectionGate />
      </ThemeProvider>
    </ColorModeContext>
  );
}

/** Holds the UI back for the (at most 3 s) first health check, so pages never flash the wrong data. */
function ConnectionGate() {
  useConnectionManager();
  const mode = useAppSelector((s) => s.connection.mode);
  if (mode === 'checking') {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          p: 2,
        }}
      >
        <Box>
          <CircularProgress />
          <Typography sx={{ mt: 2 }} color="text.secondary">
            Connecting to the live garage…
          </Typography>
        </Box>
      </Box>
    );
  }
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<LiveMapPage />} />
        <Route path="reservations" element={<Lazy page={<ReservationsPage />} />} />
        <Route path="analytics" element={<Lazy page={<AnalyticsPage />} />} />
        <Route path="garages" element={<Lazy page={<GaragesPage />} />} />
        <Route path="simulator" element={<Lazy page={<SimulatorPage />} />} />
        <Route path="admin" element={<Lazy page={<AdminPage />} />} />
        <Route path="about" element={<Lazy page={<AboutPage />} />} />
        <Route path="receipt/:id" element={<Lazy page={<ReceiptPage />} />} />
        <Route path="check-in" element={<Lazy page={<CheckInPage />} />} />
        <Route path="*" element={<LiveMapPage />} />
      </Route>
    </Routes>
  );
}

function Lazy({ page }: { page: React.ReactNode }) {
  return <Suspense fallback={<CircularProgress sx={{ m: 4 }} />}>{page}</Suspense>;
}
