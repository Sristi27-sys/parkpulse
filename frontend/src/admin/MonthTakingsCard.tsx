import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DownloadIcon from '@mui/icons-material/Download';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  IconButton,
  Paper,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useTheme,
} from '@mui/material';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import { useGetAdminTakingsQuery, useLazyGetTakingsCsvQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import type { DayTakings } from '../api/types';
import { garageDate } from '../demo/time';
import { rupees } from '../format';
import { dayLabel, monthLabel, shiftMonth } from './months';
import { saveFile } from './saveFile';

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

function bookings(n: number): string {
  return `${n} paid booking${n === 1 ? '' : 's'}`;
}

/** A garage's takings month by month: every payment is kept, so past months stay readable. */
export function MonthTakingsCard({ garageId }: { garageId: number }) {
  const theme = useTheme();
  const thisMonth = garageDate(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [showTable, setShowTable] = useState(false);
  const { data, error, isFetching } = useGetAdminTakingsQuery(
    { garageId, month },
    { pollingInterval: 60_000 },
  );
  const current = data?.month === month ? data : undefined;
  const best = current?.days.reduce<DayTakings | undefined>(
    (top, d) => (d.revenuePaise > (top?.revenuePaise ?? 0) ? d : top),
    undefined,
  );
  const rows = current?.days.map((d) => ({ ...d, day: Number(d.date.slice(8)) })) ?? [];
  const [fetchCsv, { isFetching: downloading }] = useLazyGetTakingsCsvQuery();
  const [downloadError, setDownloadError] = useState<string | null>(null);

  /** The month's paid bookings as a CSV file, for the accounts. */
  const download = async () => {
    setDownloadError(null);
    const result = await fetchCsv({ garageId, month });
    if (result.error || result.data === undefined) {
      setDownloadError(messageOf(result.error));
      return;
    }
    saveFile(`parkpulse-garage-${garageId}-${month}.csv`, result.data, 'text/csv;charset=utf-8');
  };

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
            Takings by month
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <IconButton
              size="small"
              aria-label="Previous month"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
            >
              <ChevronLeftIcon />
            </IconButton>
            <Typography sx={{ minWidth: 132, textAlign: 'center' }} aria-live="polite">
              {monthLabel(month)}
            </Typography>
            <IconButton
              size="small"
              aria-label="Next month"
              disabled={month >= thisMonth}
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
            >
              <ChevronRightIcon />
            </IconButton>
          </Box>
        </Box>

        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {messageOf(error)}
          </Alert>
        ) : (
          <>
            <Box sx={{ mt: 1.5 }}>
              <Typography variant="h4" component="p" aria-label={`Takings in ${monthLabel(month)}`}>
                {current ? rupees(current.revenuePaise) : <Skeleton width={120} />}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {current
                  ? current.paid > 0
                    ? `${bookings(current.paid)}${best ? ` · best day ${dayLabel(best.date)}, ${rupees(best.revenuePaise)}` : ''}`
                    : month === thisMonth
                      ? 'No takings this month yet.'
                      : 'No takings in this month.'
                  : isFetching
                    ? 'Loading…'
                    : ''}
              </Typography>
              {current && current.passesSold > 0 && (
                <Typography variant="body2" aria-label="Monthly pass takings">
                  Plus {rupees(current.passRevenuePaise)} from {current.passesSold} monthly pass
                  {current.passesSold === 1 ? '' : 'es'}.
                </Typography>
              )}
            </Box>

            <Box sx={{ height: 220, mt: 2 }}>
              {current ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid
                      vertical={false}
                      strokeDasharray="3 3"
                      stroke={theme.palette.divider}
                    />
                    <XAxis
                      dataKey="day"
                      interval="preserveStartEnd"
                      tickLine={false}
                      tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                    />
                    <YAxis
                      dataKey="revenuePaise"
                      width={56}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(paise: number) => `₹${compact.format(paise / 100)}`}
                      tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                    />
                    <Tooltip cursor={{ fill: theme.palette.action.hover }} content={DayTooltip} />
                    <Bar
                      dataKey="revenuePaise"
                      name="Takings"
                      fill={theme.palette.primary.main}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton variant="rounded" height="100%" />
              )}
            </Box>

            {current && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
                <Button size="small" onClick={() => setShowTable((s) => !s)}>
                  {showTable ? 'Hide table' : 'Show as table'}
                </Button>
                <Button
                  size="small"
                  startIcon={<DownloadIcon />}
                  disabled={downloading}
                  onClick={() => void download()}
                >
                  Download CSV
                </Button>
              </Box>
            )}
            {downloadError && (
              <Alert severity="error" sx={{ mt: 1 }}>
                {downloadError}
              </Alert>
            )}
            {current && showTable && (
              <Table size="small" aria-label={`Takings by day, ${monthLabel(month)}`}>
                <TableHead>
                  <TableRow>
                    <TableCell>Day</TableCell>
                    <TableCell align="right">Paid bookings</TableCell>
                    <TableCell align="right">Takings</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {current.days
                    .filter((d) => d.paid > 0)
                    .map((d) => (
                      <TableRow key={d.date}>
                        <TableCell>{dayLabel(d.date)}</TableCell>
                        <TableCell align="right">{d.paid}</TableCell>
                        <TableCell align="right">{rupees(d.revenuePaise)}</TableCell>
                      </TableRow>
                    ))}
                  {current.paid === 0 && (
                    <TableRow>
                      <TableCell colSpan={3}>No takings in this month.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DayTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const day = payload?.[0]?.payload as (DayTakings & { day: number }) | undefined;
  if (!active || !day) return null;
  return (
    <Paper elevation={3} sx={{ px: 1.5, py: 1 }}>
      <Typography variant="subtitle2">{dayLabel(day.date)}</Typography>
      <Typography variant="body2">{rupees(day.revenuePaise)}</Typography>
      <Typography variant="caption" color="text.secondary">
        {bookings(day.paid)}
      </Typography>
    </Paper>
  );
}
