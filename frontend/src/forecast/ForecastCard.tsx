import InsightsIcon from '@mui/icons-material/Insights';
import { Alert, Box, Card, CardContent, Skeleton, Typography, useTheme } from '@mui/material';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useGetForecastQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { hourLabel } from '../format';
import { busiest } from './forecaster';

const HOURS = 12;
const REFRESH_MS = 5 * 60_000;

/** The next 12 hours: expected occupancy as a line, with the range of the past week as a band. */
export function ForecastCard({ garageId }: { garageId: number }) {
  const theme = useTheme();
  const { data, error } = useGetForecastQuery(
    { garageId, hours: HOURS },
    { pollingInterval: REFRESH_MS },
  );
  const rows = (data?.hours ?? []).map((h) => ({
    label: hourLabel(h.hour),
    Expected: h.percent,
    range: [h.low, h.high] as [number, number],
  }));
  const peak = data ? busiest(data.hours) : undefined;

  return (
    <Card>
      <CardContent>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: 'primary.main' }}>
          <InsightsIcon />
          <Typography variant="h6" component="h2" sx={{ color: 'text.primary' }}>
            Next {HOURS} hours
          </Typography>
        </Box>
        {error && <Alert severity="error">{messageOf(error)}</Alert>}
        {data ? (
          <>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
              {data.currentPercent}% full now.
              {peak &&
                ` Busiest around ${hourLabel(peak.hour)}: about ${Math.round(peak.percent)}% full.`}
              {data.basedOnDays === 0
                ? ' No history yet, so this assumes things stay as they are.'
                : ` From the last ${data.basedOnDays} days at this garage, adjusted for today.`}
            </Typography>
            <Box sx={{ height: 260, mt: 1 }} role="figure" aria-label="Expected occupancy chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                  />
                  <Tooltip
                    formatter={(value, name) =>
                      Array.isArray(value)
                        ? [`${String(value[0])}-${String(value[1])}%`, 'Past week range']
                        : [`${String(value)}%`, String(name)]
                    }
                    contentStyle={{
                      background: theme.palette.background.paper,
                      borderColor: theme.palette.divider,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="range"
                    stroke="none"
                    fill={theme.palette.primary.main}
                    fillOpacity={0.15}
                  />
                  <Line
                    type="monotone"
                    dataKey="Expected"
                    stroke={theme.palette.primary.main}
                    strokeWidth={2.5}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </Box>
          </>
        ) : (
          !error && <Skeleton variant="rounded" height={280} sx={{ mt: 1 }} />
        )}
      </CardContent>
    </Card>
  );
}
