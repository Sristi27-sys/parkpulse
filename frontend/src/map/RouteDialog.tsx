import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { parkpulseApi, useGetGaragesQuery, useGetSpacesQuery } from '../api/parkpulseApi';
import type { Level } from '../api/types';
import { useAppDispatch } from '../app/hooks';
import { FloorMap } from './FloorMap';
import { computeLanes } from './lanes';
import { routeTo } from './route';

/** What the dialog needs to know about the booking. */
export interface RouteTarget {
  spaceId: number;
  spaceCode: string;
  levelId: number;
}

interface RouteDialogProps {
  target: RouteTarget | null;
  onClose: () => void;
}

/** "Route": the level's floor map with the way from the entrance to the booked space, and directions. */
export function RouteDialog({ target, onClose }: RouteDialogProps) {
  return (
    <Dialog open={target !== null} onClose={onClose} fullWidth maxWidth="md">
      {target && <RouteContent target={target} />}
      <DialogActions>
        <Button onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}

function RouteContent({ target }: { target: RouteTarget }) {
  const level = useLevel(target.levelId);
  const { data: spaces, isError } = useGetSpacesQuery(target.levelId);
  const space = spaces?.find((s) => s.id === target.spaceId);
  const route = useMemo(
    () => (level && spaces && space ? routeTo(level, computeLanes(level, spaces), space) : null),
    [level, spaces, space],
  );

  return (
    <>
      <DialogTitle>Route to {target.spaceCode}</DialogTitle>
      <DialogContent>
        {isError ? (
          <Alert severity="error">Couldn’t load the floor map. Please try again.</Alert>
        ) : !level || !spaces ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress aria-label="Loading the floor map" />
          </Box>
        ) : !route ? (
          <Alert severity="info">This level has no aisles to show a route on.</Alert>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              {level.name} · about {route.metres} m from the entrance
            </Typography>
            <FloorMap
              level={level}
              spaces={spaces}
              onSelectSpace={() => undefined}
              route={route}
              interactive={false}
            />
            <Box component="ol" sx={{ pl: 2.5, mt: 2, mb: 0 }} aria-label="Directions">
              {route.steps.map((step) => (
                <Typography component="li" variant="body1" key={step} sx={{ mb: 0.5 }}>
                  {step}
                </Typography>
              ))}
            </Box>
          </>
        )}
      </DialogContent>
    </>
  );
}

/** A level by id, from the cached level lists of each garage. */
function useLevel(levelId: number): Level | undefined {
  const dispatch = useAppDispatch();
  const { data: garages } = useGetGaragesQuery();
  const [level, setLevel] = useState<Level>();
  useEffect(() => {
    if (!garages) return undefined;
    let active = true;
    const requests = garages.map((g) => dispatch(parkpulseApi.endpoints.getLevels.initiate(g.id)));
    void Promise.all(requests.map((r) => r.unwrap().catch(() => [] as Level[]))).then((lists) => {
      if (active) setLevel(lists.flat().find((l) => l.id === levelId));
    });
    return () => {
      active = false;
      requests.forEach((r) => r.unsubscribe());
    };
  }, [garages, levelId, dispatch]);
  return level;
}
