import {
  Box,
  Card,
  CardContent,
  LinearProgress,
  Skeleton,
  Typography,
  useTheme,
} from '@mui/material';
import type { SpaceStatus, StatusCounts } from '../api/types';
import { percent } from '../format';
import { statusColors, statusLabels } from '../theme';

const ORDER: { status: SpaceStatus; key: keyof StatusCounts }[] = [
  { status: 'FREE', key: 'free' },
  { status: 'OCCUPIED', key: 'occupied' },
  { status: 'RESERVED', key: 'reserved' },
];

/** Free / occupied / reserved for the whole garage; updated live. */
export function SummaryCards({ totals }: { totals: StatusCounts | undefined }) {
  const theme = useTheme();
  const colors = statusColors[theme.palette.mode];
  return (
    <Box
      sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(3, 1fr)' } }}
      aria-label="Garage summary"
    >
      {ORDER.map(({ status, key }) => (
        <Card key={status} sx={{ borderTop: `4px solid ${colors[status]}` }}>
          <CardContent sx={{ py: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
            <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              {statusLabels[status]}
            </Typography>
            {totals ? (
              <>
                <Typography
                  variant="h4"
                  component="p"
                  sx={{ fontWeight: 700, fontSize: { xs: '1.6rem', sm: '2.1rem' } }}
                  aria-label={`${statusLabels[status]} spaces`}
                >
                  {totals[key]}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={percent(totals[key], totals.total)}
                  sx={{
                    mt: 1,
                    height: 6,
                    borderRadius: 3,
                    '& .MuiLinearProgress-bar': { bgcolor: colors[status] },
                  }}
                  aria-hidden
                />
              </>
            ) : (
              <Skeleton width="60%" height={44} />
            )}
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}

export function Legend() {
  const theme = useTheme();
  const colors = statusColors[theme.palette.mode];
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
      {ORDER.map(({ status }) => (
        <Box key={status} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Box sx={{ width: 14, height: 14, borderRadius: 0.75, bgcolor: colors[status] }} />
          <Typography variant="body2">{statusLabels[status]}</Typography>
        </Box>
      ))}
      <Typography variant="body2" color="text.secondary">
        ⚡ EV charger · ♿ Accessible
      </Typography>
    </Box>
  );
}
