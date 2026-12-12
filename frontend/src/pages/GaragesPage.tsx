import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  LinearProgress,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router';
import { useGetForecastQuery, useGetRatesQuery, useGetSummaryQuery } from '../api/parkpulseApi';
import { busiest } from '../forecast/forecaster';
import type { Garage } from '../api/types';
import { useAppDispatch } from '../app/hooks';
import { hourLabel, rupees } from '../format';
import { garageSelected } from '../garage/garageSlice';
import { availability, availabilityColors, availabilityLabels } from '../garage/occupancy';
import { useGarage } from '../garage/useGarage';
import { useLiveSummary } from '../live/useLiveSpaces';

// Leaflet only loads on this page.
const GarageMap = lazy(() => import('../garage/GarageMap'));

export default function GaragesPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { garageId, garages } = useGarage();
  const open = (id: number) => {
    dispatch(garageSelected(id));
    void navigate('/');
  };

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h1">Garages</Typography>
        <Typography color="text.secondary">
          Every ParkPulse garage, with its free spaces right now. Pick one to see its live floor
          map.
        </Typography>
      </Box>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '3fr 2fr' } }}>
        {/* Only as tall as the map: the garage list beside it can be taller. */}
        <Card sx={{ alignSelf: 'start' }}>
          <Suspense fallback={<Skeleton variant="rectangular" height={440} />}>
            <GarageMap garages={garages} selectedId={garageId} onOpen={open} />
          </Suspense>
        </Card>
        <Stack spacing={2}>
          {garages.map((g) => (
            <GarageCard key={g.id} garage={g} selected={g.id === garageId} onOpen={open} />
          ))}
        </Stack>
      </Box>
    </Stack>
  );
}

function GarageCard({
  garage,
  selected,
  onOpen,
}: {
  garage: Garage;
  selected: boolean;
  onOpen: (garageId: number) => void;
}) {
  const { data: summary } = useGetSummaryQuery(garage.id);
  const { data: rates } = useGetRatesQuery(garage.id);
  const { data: forecast } = useGetForecastQuery({ garageId: garage.id, hours: 12 });
  const peak = forecast && forecast.basedOnDays > 0 ? busiest(forecast.hours) : undefined;
  useLiveSummary(garage.id);
  const totals = summary?.totals;
  const level = availability(totals);
  const standard = rates?.find((r) => r.spaceType === 'STANDARD');
  return (
    <Card
      variant={selected ? 'elevation' : 'outlined'}
      sx={selected ? { outline: 2, outlineColor: 'primary.main' } : undefined}
      aria-label={garage.name}
    >
      <CardContent sx={{ pb: 1 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Box>
            <Typography variant="h6" component="h2">
              {garage.name}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {garage.address}
            </Typography>
          </Box>
          {level && (
            <Chip
              size="small"
              color={availabilityColors[level]}
              label={availabilityLabels[level]}
            />
          )}
        </Stack>
        {totals ? (
          <Box sx={{ mt: 1.5 }}>
            <Typography variant="body2">
              <strong>{totals.free}</strong> of {totals.total} spaces free
              {standard && ` · from ${rupees(standard.paisePerHour)}/h`}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={(100 * totals.free) / Math.max(1, totals.total)}
              color={level ? availabilityColors[level] : 'primary'}
              sx={{ mt: 0.5, height: 6, borderRadius: 3 }}
              aria-label={`${garage.name}: share of spaces free`}
            />
            {peak && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mt: 0.5 }}
              >
                Busiest in the next 12 h: around {hourLabel(peak.hour)}, about{' '}
                {Math.round(peak.percent)}% full
              </Typography>
            )}
          </Box>
        ) : (
          <Skeleton width="60%" />
        )}
      </CardContent>
      <CardActions>
        <Button size="small" onClick={() => onOpen(garage.id)}>
          {selected ? 'Back to live map' : 'Open live map'}
        </Button>
      </CardActions>
    </Card>
  );
}
