import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Skeleton,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useGetHourlyQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import type { HourlyOccupancy } from '../api/types';
import { ForecastCard } from '../forecast/ForecastCard';
import { GaragePicker } from '../garage/GaragePicker';
import { useGarage } from '../garage/useGarage';
import { garageDate, shiftDate } from '../demo/time';
import { hourLabel } from '../format';

const LEVEL_COLORS = ['#1e88e5', '#8e24aa', '#00897b', '#f4511e'];

export default function AnalyticsPage() {
  const theme = useTheme();
  const today = garageDate(new Date());
  // Yesterday by default: a complete day (today is still in progress).
  const [date, setDate] = useState(() => shiftDate(today, -1));
  const { garageId } = useGarage();
  const { data, isFetching, error } = useGetHourlyQuery({ garageId, date });
  const rows = useMemo(() => (data ? toRows(data) : []), [data]);
  const peak = data?.overall.peak;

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
        <Box>
          <Typography variant="h1">Occupancy by hour</Typography>
          <Typography color="text.secondary">
            Share of spaces with a car in them, averaged over each hour (Asia/Kolkata time).
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap', rowGap: 1.5 }}>
          <GaragePicker />
          <TextField
            type="date"
            label="Day"
            size="small"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }}
          />
        </Stack>
      </Box>

      {error && <Alert severity="error">{messageOf(error)}</Alert>}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 3fr' } }}>
        <Card>
          <CardContent>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: 'primary.main' }}>
              <TrendingUpIcon />
              <Typography variant="overline">Peak hour</Typography>
            </Box>
            {peak && peak.occupancyPercent !== null ? (
              <>
                <Typography variant="h3" component="p" sx={{ fontWeight: 700 }}>
                  {hourLabel(peak.hour)}
                </Typography>
                <Typography color="text.secondary">
                  {peak.occupancyPercent}% full across all levels
                </Typography>
                {data?.levels.map((l) => (
                  <Typography key={l.levelId} variant="body2" sx={{ mt: 1 }}>
                    {l.name}:{' '}
                    {l.peak ? `${hourLabel(l.peak.hour)} (${l.peak.occupancyPercent}%)` : '–'}
                  </Typography>
                ))}
              </>
            ) : (
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                {isFetching ? 'Loading…' : 'No data for this day yet.'}
              </Typography>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent sx={{ height: 360 }}>
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                  <XAxis
                    dataKey="label"
                    interval={2}
                    tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                  />
                  <Tooltip
                    formatter={(value) => `${String(value)}%`}
                    contentStyle={{
                      background: theme.palette.background.paper,
                      borderColor: theme.palette.divider,
                    }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="All levels"
                    stroke={theme.palette.text.primary}
                    strokeDasharray="6 4"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                  />
                  {data.levels.map((l, i) => (
                    <Line
                      key={l.levelId}
                      type="monotone"
                      dataKey={l.name}
                      stroke={LEVEL_COLORS[i % LEVEL_COLORS.length]}
                      strokeWidth={2.5}
                      dot={false}
                      connectNulls={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <Skeleton variant="rounded" height="100%" />
            )}
          </CardContent>
        </Card>
      </Box>

      <ForecastCard garageId={garageId} />
    </Stack>
  );
}

type Row = { label: string } & Record<string, number | string | null>;

function toRows(data: HourlyOccupancy): Row[] {
  return data.overall.hours.map((point) => {
    const row: Row = { label: hourLabel(point.hour), 'All levels': point.occupancyPercent };
    for (const level of data.levels) {
      row[level.name] = level.hours[point.hour]?.occupancyPercent ?? null;
    }
    return row;
  });
}
