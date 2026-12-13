import LocalParkingIcon from '@mui/icons-material/LocalParking';
import { AppBar, Box, Container, Tab, Tabs, Toolbar, Typography } from '@mui/material';
import { Link, Outlet, useLocation } from 'react-router';
import { AccountButton } from '../auth/AccountButton';
import { useGarage } from '../garage/useGarage';
import { NotificationCenter } from '../notifications/NotificationCenter';
import { UpdateNotice } from '../pwa/UpdateNotice';
import { ColorModeButton } from './ColorModeButton';
import { ConnectionIndicator } from './ConnectionIndicator';
import { DemoBanner } from './DemoBanner';

const NAV = [
  { path: '/', label: 'Live map' },
  { path: '/garages', label: 'Garages' },
  { path: '/reservations', label: 'Reservations' },
  { path: '/check-in', label: 'Check in' },
  { path: '/analytics', label: 'Analytics' },
  { path: '/simulator', label: 'Simulator' },
  { path: '/admin', label: 'Admin' },
  { path: '/about', label: 'About' },
] as const;

export function AppLayout() {
  const { pathname } = useLocation();
  const current = NAV.find((n) => n.path === pathname)?.path ?? false;
  const { garage } = useGarage();

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="sticky" elevation={0} sx={{ displayPrint: 'none' }}>
        <Toolbar sx={{ gap: 1.5 }}>
          <LocalParkingIcon aria-hidden />
          <Typography
            variant="h6"
            component={Link}
            to="/"
            sx={{ color: 'inherit', textDecoration: 'none', fontWeight: 700 }}
          >
            ParkPulse
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.9, display: { xs: 'none', md: 'block' } }}>
            {garage && `${garage.name}, ${garage.city}`}
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <ConnectionIndicator />
          <ColorModeButton />
          <NotificationCenter />
          <AccountButton />
        </Toolbar>
        <Tabs
          value={current}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          textColor="inherit"
          slotProps={{ indicator: { sx: { bgcolor: 'common.white', height: 3 } } }}
          // MUI dims unselected tabs to 60%, which is under 4.5:1 on the blue bar; 90% passes.
          sx={{ px: { xs: 0, sm: 1 }, '& .MuiTab-root:not(.Mui-selected)': { opacity: 0.9 } }}
          aria-label="Pages"
        >
          {NAV.map((n) => (
            <Tab key={n.path} label={n.label} value={n.path} component={Link} to={n.path} />
          ))}
        </Tabs>
      </AppBar>
      <Box sx={{ displayPrint: 'none' }}>
        <DemoBanner />
      </Box>
      <Container component="main" maxWidth="lg" sx={{ py: { xs: 2, sm: 3 }, px: { xs: 2, sm: 3 } }}>
        <Outlet />
      </Container>
      <UpdateNotice />
    </Box>
  );
}
