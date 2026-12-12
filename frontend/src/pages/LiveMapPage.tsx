import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Skeleton,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useGetLevelsQuery, useGetSpacesQuery, useGetSummaryQuery } from '../api/parkpulseApi';
import type { Reservation, Space } from '../api/types';
import { slotLabel } from '../format';
import { EvChargers } from '../ev/EvChargers';
import { GaragePicker } from '../garage/GaragePicker';
import { useGarage } from '../garage/useGarage';
import { useLiveSpaces, useLiveSummary } from '../live/useLiveSpaces';
import { FloorMap } from '../map/FloorMap';
import { Legend, SummaryCards } from '../map/SummaryCards';
import { WatchDialog } from '../notifications/WatchDialog';
import { ReserveDialog } from '../reservations/ReserveDialog';

export default function LiveMapPage() {
  const { garageId } = useGarage();
  // Keyed by garage, so switching garage starts again on its first level.
  return <GarageLiveMap key={garageId} garageId={garageId} />;
}

function GarageLiveMap({ garageId }: { garageId: number }) {
  const navigate = useNavigate();
  const { data: levels, isError: levelsFailed } = useGetLevelsQuery(garageId);
  // Live events only patch the level on screen. Refetch when a level (or this page) is shown again,
  // otherwise a cached level would show spaces as they were when you last looked.
  const { data: summary } = useGetSummaryQuery(garageId, { refetchOnMountOrArgChange: true });
  const [levelIndex, setLevelIndex] = useState(0);
  const level = levels?.[Math.min(levelIndex, levels.length - 1)];
  const { data: spaces, isError: spacesFailed } = useGetSpacesQuery(level?.id ?? 0, {
    skip: !level,
    refetchOnMountOrArgChange: true,
  });
  const [selected, setSelected] = useState<Space | null>(null);
  const [reserved, setReserved] = useState<Reservation | null>(null);

  useLiveSpaces(level?.id);
  useLiveSummary(garageId);

  const levelCounts = summary?.levels.find((l) => l.levelId === level?.id)?.counts;

  return (
    <Stack spacing={2.5}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 2,
          justifyContent: 'space-between',
          alignItems: 'flex-end',
        }}
      >
        <Box sx={{ flex: '1 1 420px' }}>
          <Typography variant="h1">Live floor map</Typography>
          <Typography color="text.secondary">
            Spaces change colour the moment a sensor reports a car arriving or leaving. Click a
            green space to reserve it, or a taken one to get an alert when it frees up.
          </Typography>
        </Box>
        <GaragePicker />
      </Box>

      <SummaryCards totals={summary?.totals} />

      <Card>
        <Tabs
          value={levelIndex}
          onChange={(_, i: number) => setLevelIndex(i)}
          variant="scrollable"
          aria-label="Levels"
          sx={{ borderBottom: 1, borderColor: 'divider', px: 1 }}
        >
          {(levels ?? []).map((l) => (
            <Tab key={l.id} label={l.name} />
          ))}
        </Tabs>
        <CardContent>
          {(levelsFailed || spacesFailed) && (
            <Alert severity="error">
              Could not load the floor map. Refresh the page to try again.
            </Alert>
          )}
          {level && spaces ? (
            <FloorMap level={level} spaces={spaces} onSelectSpace={setSelected} />
          ) : (
            !levelsFailed && (
              <Skeleton
                variant="rounded"
                sx={{ width: '100%', aspectRatio: '1000 / 640', height: 'auto' }}
              />
            )
          )}
          <Box
            sx={{
              mt: 2,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 2,
              justifyContent: 'space-between',
            }}
          >
            <Legend />
            {levelCounts && (
              <Typography variant="body2" color="text.secondary">
                {level?.name}: {levelCounts.free} free of {levelCounts.total}
              </Typography>
            )}
          </Box>
        </CardContent>
      </Card>

      {spaces && <EvChargers spaces={spaces} />}

      <ReserveDialog
        space={selected?.status === 'FREE' ? selected : null}
        onClose={() => setSelected(null)}
        onReserved={(reservation) => {
          setSelected(null);
          setReserved(reservation);
        }}
      />
      <WatchDialog
        space={selected && selected.status !== 'FREE' ? selected : null}
        onClose={() => setSelected(null)}
      />
      <Snackbar open={reserved !== null} autoHideDuration={8000} onClose={() => setReserved(null)}>
        <Alert
          severity="success"
          variant="filled"
          onClose={() => setReserved(null)}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() =>
                reserved && navigate(`/reservations?plate=${encodeURIComponent(reserved.plate)}`)
              }
            >
              View
            </Button>
          }
        >
          {reserved &&
            (reserved.status === 'SCHEDULED'
              ? `Space ${reserved.spaceCode} is booked for ${reserved.plate}, ` +
                `${slotLabel(reserved.startsAt, reserved.expiresAt)}.`
              : `Space ${reserved.spaceCode} is held for ${reserved.plate}.`)}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
