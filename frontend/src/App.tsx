import {
  Box,
  CircularProgress,
  CssBaseline,
  ThemeProvider,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { lazy, Suspense, useMemo } from 'react';
import { Route, Routes } from 'react-router';
import { useAppSelector } from './app/hooks';
import { useConnectionManager } from './connection/useConnectionManager';
import { AppLayout } from './layout/AppLayout';
import LiveMapPage from './pages/LiveMapPage';
import { makeTheme } from './theme';

// The map is the landing page; the rest load on first visit (Recharts is the heaviest).
const ReservationsPage = lazy(() => import('./pages/ReservationsPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const SimulatorPage = lazy(() => import('./pages/SimulatorPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));

export default function App() {
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = useMemo(() => makeTheme(prefersDark ? 'dark' : 'light'), [prefersDark]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ConnectionGate />
    </ThemeProvider>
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
        <Route path="simulator" element={<Lazy page={<SimulatorPage />} />} />
        <Route path="about" element={<Lazy page={<AboutPage />} />} />
        <Route path="*" element={<LiveMapPage />} />
      </Route>
    </Routes>
  );
}

function Lazy({ page }: { page: React.ReactNode }) {
  return <Suspense fallback={<CircularProgress sx={{ m: 4 }} />}>{page}</Suspense>;
}
