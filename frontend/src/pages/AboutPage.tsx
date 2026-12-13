import GitHubIcon from '@mui/icons-material/GitHub';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import {
  Box,
  Button,
  Card,
  CardContent,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  Typography,
} from '@mui/material';
import { REPO_URL, SWAGGER_URL } from '../config';
import { NEXT_STEPS } from './nextSteps';

const FLOW = [
  { title: 'Sensors', detail: 'Simulator: arrivals & departures, rush-hour weighted' },
  {
    title: 'Spring Boot API',
    detail: 'Services enforce the rules; optimistic locking stops double booking',
  },
  { title: 'Event bus', detail: 'In-memory (default) or Kafka topic space-events' },
  { title: 'STOMP /ws', detail: 'Topic per level, throttled garage summary' },
  { title: 'React', detail: 'Events patch the RTK Query cache; Konva redraws one space' },
];

const STACK: [string, string][] = [
  [
    'Frontend',
    'React 19, TypeScript (strict), Vite, Redux Toolkit + RTK Query, Material UI, react-konva, Recharts, Leaflet, React Router',
  ],
  [
    'Real-time',
    'STOMP over native WebSocket (@stomp/stompjs) with heartbeats and reconnect backoff; Web Push (VAPID) for alerts with the app closed',
  ],
  [
    'In the browser',
    'Tesseract.js number-plate scan, QR passes read with the BarcodeDetector API, an installable PWA with a service worker',
  ],
  [
    'Backend',
    'Java 21, Spring Boot 3.5 (Web, WebSocket, Data JPA, Validation, Actuator, Security with JWT, Mail), springdoc-openapi',
  ],
  [
    'Data',
    'PostgreSQL 16 with Flyway migrations; optimistic locking via @Version, an exclusion constraint for bookings ahead, an advisory lock so one API copy runs the scheduled jobs',
  ],
  ['Messaging', 'Spring Kafka behind a SpaceEventPublisher interface (profile "kafka")'],
  ['Observability', 'Micrometer with Prometheus metrics, OpenTelemetry traces (OTLP export)'],
  [
    'Testing',
    'JUnit 5, Mockito, Testcontainers, a 20-thread double-booking test; Vitest + Testing Library; Playwright with axe-core; Lighthouse CI; k6 load test',
  ],
  ['Delivery', 'Docker, GitHub Actions, GitHub Pages (frontend), Render (API), Neon (database)'],
];

export default function AboutPage() {
  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h1">About ParkPulse</Typography>
        <Typography color="text.secondary" sx={{ maxWidth: 760 }}>
          A real-time smart parking dashboard. Sensor events flow from the backend to every open
          browser in well under a second, and two people reserving the same space at the same moment
          can never both succeed.
        </Typography>
      </Box>

      <Card>
        <CardContent>
          <Typography variant="h2" gutterBottom>
            How an event travels
          </Typography>
          <Box
            role="list"
            aria-label="Architecture"
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              alignItems: 'stretch',
              gap: 1,
            }}
          >
            {FLOW.map((step, i) => (
              <Box
                key={step.title}
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', md: 'row' },
                  alignItems: 'center',
                  flex: 1,
                  gap: 1,
                }}
              >
                <Box
                  role="listitem"
                  sx={{
                    flex: 1,
                    width: '100%',
                    p: 1.5,
                    borderRadius: 2,
                    border: 1,
                    borderColor: i === 1 ? 'primary.main' : 'divider',
                    bgcolor: i === 1 ? 'action.hover' : 'transparent',
                  }}
                >
                  <Typography variant="subtitle2">{step.title}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {step.detail}
                  </Typography>
                </Box>
                {i < FLOW.length - 1 && (
                  <Typography
                    aria-hidden
                    color="text.secondary"
                    sx={{ transform: { xs: 'rotate(90deg)', md: 'none' } }}
                  >
                    →
                  </Typography>
                )}
              </Box>
            ))}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Every change is stored in PostgreSQL first and only published after the transaction
            commits. When the free API is asleep, this page runs the same logic in your browser
            (demo mode) and switches to live data as soon as the API answers.
          </Typography>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h2" gutterBottom>
            Tech stack
          </Typography>
          <TableContainer>
            <Table size="small">
              <TableBody>
                {STACK.map(([area, tech]) => (
                  <TableRow key={area}>
                    <TableCell
                      component="th"
                      scope="row"
                      sx={{ fontWeight: 600, whiteSpace: 'nowrap', verticalAlign: 'top' }}
                    >
                      {area}
                    </TableCell>
                    <TableCell>{tech}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h2" gutterBottom>
            What I'd do next
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {NEXT_STEPS.map((step) => (
              <Typography key={step} component="li" variant="body2" sx={{ py: 0.25 }}>
                {step}
              </Typography>
            ))}
          </Box>
        </CardContent>
      </Card>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        <Button
          variant="contained"
          startIcon={<GitHubIcon />}
          href={REPO_URL}
          target="_blank"
          rel="noopener"
        >
          Source on GitHub
        </Button>
        {SWAGGER_URL && (
          <Button
            variant="outlined"
            endIcon={<OpenInNewIcon />}
            href={SWAGGER_URL}
            target="_blank"
            rel="noopener"
          >
            API docs (Swagger)
          </Button>
        )}
      </Box>

      <Typography variant="body2" color="text.secondary">
        Built by Sristi Rajput ·{' '}
        <Link href="https://www.linkedin.com/in/sristi-rajput" target="_blank" rel="noopener">
          LinkedIn
        </Link>{' '}
        ·{' '}
        <Link href="https://github.com/Sristi27-sys" target="_blank" rel="noopener">
          GitHub
        </Link>
      </Typography>
    </Stack>
  );
}
