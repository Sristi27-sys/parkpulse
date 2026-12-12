import 'leaflet/dist/leaflet.css';
import { Box, Button, Typography, useTheme } from '@mui/material';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet';
import { useGetSummaryQuery } from '../api/parkpulseApi';
import type { Garage } from '../api/types';
import { useLiveSummary } from '../live/useLiveSpaces';
import { availability, availabilityColors } from './occupancy';

interface GarageMapProps {
  garages: Garage[];
  selectedId: number;
  onOpen: (garageId: number) => void;
}

/** OpenStreetMap with one marker per garage, coloured by how many spaces are free right now. */
export default function GarageMap({ garages, selectedId, onOpen }: GarageMapProps) {
  if (garages.length === 0) return null;
  const bounds = garages.map((g) => [g.latitude, g.longitude] as [number, number]);
  return (
    <Box sx={{ height: { xs: 320, md: 440 }, borderRadius: 2, overflow: 'hidden' }}>
      <MapContainer
        bounds={bounds}
        boundsOptions={{ padding: [48, 48] }}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {garages.map((g) => (
          <GarageMarker key={g.id} garage={g} selected={g.id === selectedId} onOpen={onOpen} />
        ))}
      </MapContainer>
    </Box>
  );
}

function GarageMarker({
  garage,
  selected,
  onOpen,
}: {
  garage: Garage;
  selected: boolean;
  onOpen: (garageId: number) => void;
}) {
  const theme = useTheme();
  const { data: summary } = useGetSummaryQuery(garage.id);
  useLiveSummary(garage.id);
  const level = availability(summary?.totals);
  const color = level ? theme.palette[availabilityColors[level]].main : theme.palette.grey[500];
  return (
    <CircleMarker
      center={[garage.latitude, garage.longitude]}
      radius={selected ? 16 : 12}
      pathOptions={{
        color: theme.palette.background.paper,
        weight: 3,
        fillColor: color,
        fillOpacity: 0.95,
      }}
    >
      <Tooltip direction="top" offset={[0, -12]}>
        {garage.name}
        {summary && ` · ${summary.totals.free} free`}
      </Tooltip>
      <Popup>
        <Typography variant="subtitle2">{garage.name}</Typography>
        <Typography variant="body2">{garage.address}</Typography>
        {summary && (
          <Typography variant="body2">
            {summary.totals.free} of {summary.totals.total} spaces free
          </Typography>
        )}
        <Button size="small" sx={{ mt: 1 }} onClick={() => onOpen(garage.id)}>
          Open live map
        </Button>
      </Popup>
    </CircleMarker>
  );
}
