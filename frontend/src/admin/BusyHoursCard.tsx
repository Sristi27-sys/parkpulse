import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { useState } from 'react';
import { useGetBusyHoursQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { busiest, hourLabel, RAMP, rampIndex } from './busyHours';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Admin: when the garage is usually full, by weekday and hour, as a heatmap with a table view. */
export function BusyHoursCard({ garageId }: { garageId: number }) {
  const theme = useTheme();
  const [weeks, setWeeks] = useState(4);
  const [showTable, setShowTable] = useState(false);
  const { data, error } = useGetBusyHoursQuery({ garageId, weeks });
  const current = data?.garageId === garageId && data.weeks === weeks ? data : undefined;
  const ramp = theme.palette.mode === 'dark' ? [...RAMP].reverse() : RAMP;
  const top = current ? busiest(current.cells) : undefined;
  const at = (day: number, hour: number) => current?.cells[(day - 1) * 24 + hour]?.percent ?? null;

  return (
    <Card>
      <CardContent>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Typography variant="h6" component="h2">
            Busiest hours
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={weeks}
            onChange={(_, value: number | null) => value && setWeeks(value)}
            aria-label="Weeks to average"
          >
            {[1, 4, 8].map((w) => (
              <ToggleButton key={w} value={w}>
                {w === 1 ? 'Last week' : `${w} weeks`}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Average occupancy by weekday and hour (garage time)
          {current ? `, from ${current.basedOnDays} days with data.` : '.'}
          {top && (
            <>
              {' '}
              Usually busiest:{' '}
              <strong>{`${DAYS[top.dayOfWeek - 1]} ${hourLabel(top.hour)}`}</strong>,{' '}
              {Math.round(top.percent)}% full.
            </>
          )}
        </Typography>

        {error ? (
          <Alert severity="error">{messageOf(error)}</Alert>
        ) : !current ? (
          <Skeleton variant="rounded" height={190} />
        ) : current.basedOnDays === 0 ? (
          <Alert severity="info">No sensor data in this period yet.</Alert>
        ) : (
          <>
            <Box sx={{ overflowX: 'auto' }}>
              <Box
                role="img"
                aria-label={`Heatmap of average occupancy by weekday and hour${top ? `; busiest ${DAYS[top.dayOfWeek - 1]} ${hourLabel(top.hour)} at ${Math.round(top.percent)}%` : ''}`}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '2.5rem repeat(24, minmax(14px, 1fr))',
                  gap: '2px',
                  minWidth: 440,
                }}
              >
                {DAYS.map((day, d) => (
                  <Box key={day} sx={{ display: 'contents' }}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ lineHeight: '22px' }}
                    >
                      {day}
                    </Typography>
                    {Array.from({ length: 24 }, (_, hour) => {
                      const percent = at(d + 1, hour);
                      return (
                        <Tooltip
                          key={hour}
                          disableInteractive
                          title={`${day} ${hourLabel(hour)}–${hourLabel((hour + 1) % 24)}: ${percent === null ? 'no data' : `${Math.round(percent)}% full`}`}
                        >
                          <Box
                            role="img"
                            data-testid={`busy-${d + 1}-${hour}`}
                            sx={{
                              height: 22,
                              borderRadius: '2px',
                              bgcolor:
                                percent === null
                                  ? theme.palette.action.hover
                                  : ramp[rampIndex(percent)],
                            }}
                          />
                        </Tooltip>
                      );
                    })}
                  </Box>
                ))}
                <span />
                {Array.from({ length: 24 }, (_, hour) => (
                  <Typography
                    key={hour}
                    variant="caption"
                    color="text.secondary"
                    sx={{ textAlign: 'center', fontSize: 11 }}
                  >
                    {hour % 3 === 0 ? hour : ''}
                  </Typography>
                ))}
              </Box>
            </Box>
            <Box
              sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 1 }}
              aria-hidden="true"
            >
              <Typography variant="caption" color="text.secondary">
                0%
              </Typography>
              {ramp.map((color) => (
                <Box
                  key={color}
                  sx={{ width: 18, height: 10, borderRadius: '2px', bgcolor: color }}
                />
              ))}
              <Typography variant="caption" color="text.secondary">
                100% full
              </Typography>
            </Box>
            <Button size="small" sx={{ mt: 1 }} onClick={() => setShowTable((s) => !s)}>
              {showTable ? 'Hide table' : 'Show as table'}
            </Button>
            {showTable && (
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small" aria-label="Average occupancy by hour and weekday">
                  <TableHead>
                    <TableRow>
                      <TableCell>Hour</TableCell>
                      {DAYS.map((day) => (
                        <TableCell key={day} align="right">
                          {day}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {Array.from({ length: 24 }, (_, hour) => (
                      <TableRow key={hour}>
                        <TableCell>{hourLabel(hour)}</TableCell>
                        {DAYS.map((day, d) => {
                          const percent = at(d + 1, hour);
                          return (
                            <TableCell key={day} align="right">
                              {percent === null ? '–' : `${Math.round(percent)}%`}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
