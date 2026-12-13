import CardMembershipIcon from '@mui/icons-material/CardMembership';
import { Alert, Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useGetMyPassesQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { monthLabel } from '../admin/months';
import { garageDate } from '../demo/time';
import { rupees } from '../format';
import { BuyPassDialog } from './BuyPassDialog';

/** Signed in: the account's monthly passes, and a way to buy one. */
export function MyPasses() {
  const { data, error } = useGetMyPassesQuery();
  const [buying, setBuying] = useState(false);
  const [bought, setBought] = useState<string | null>(null);
  const thisMonth = garageDate(new Date()).slice(0, 7);
  const current = data?.filter((p) => p.month >= thisMonth) ?? [];

  return (
    <Stack spacing={1.5} component="section" aria-label="Monthly passes">
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography variant="h2" component="h2">
          Monthly passes
        </Typography>
        <Button
          variant="outlined"
          startIcon={<CardMembershipIcon />}
          onClick={() => {
            setBought(null);
            setBuying(true);
          }}
        >
          Buy a pass
        </Button>
      </Box>
      {error && <Alert severity="error">{messageOf(error)}</Alert>}
      {bought && <Alert severity="success">{bought}</Alert>}
      {data && current.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No pass for this month or next. A pass makes every booking for one car at one garage free
          for a calendar month.
        </Typography>
      )}
      {current.map((p) => (
        <Card key={p.id} variant="outlined">
          <CardContent sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            <Box sx={{ flex: 1, minWidth: 200 }}>
              <Typography sx={{ fontWeight: 600 }}>
                {p.garageName} · {p.plate}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {monthLabel(p.month)} · {p.passNumber} · {rupees(p.pricePaise)}
              </Typography>
            </Box>
            <Chip
              size="small"
              color={p.month === thisMonth ? 'success' : 'primary'}
              label={p.month === thisMonth ? 'In use' : 'Starts next month'}
            />
          </CardContent>
        </Card>
      ))}
      <BuyPassDialog
        open={buying}
        onClose={() => setBuying(false)}
        onBought={(pass) => {
          setBuying(false);
          setBought(
            `Pass ${pass.passNumber} bought: ${pass.plate} parks free at ${pass.garageName} in ${monthLabel(pass.month)}.`,
          );
        }}
      />
    </Stack>
  );
}
