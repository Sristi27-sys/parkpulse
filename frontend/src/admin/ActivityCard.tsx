import {
  Alert,
  Card,
  CardContent,
  List,
  ListItem,
  ListItemText,
  Skeleton,
  Typography,
} from '@mui/material';
import { useGetAdminActivityQuery } from '../api/parkpulseApi';
import { messageOf } from '../api/problem';
import { GARAGE_TIME_ZONE } from '../config';

const when = new Intl.DateTimeFormat('en-IN', {
  timeZone: GARAGE_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** Admin: the latest changes to rates, demand pricing and the simulator, by whom. */
export function ActivityCard() {
  const { data, error } = useGetAdminActivityQuery(undefined, { pollingInterval: 60_000 });

  return (
    <Card>
      <CardContent>
        <Typography variant="h6" component="h2">
          Activity
        </Typography>
        <Typography variant="body2" color="text.secondary">
          What admins changed, newest first.
        </Typography>
        {error ? (
          <Alert severity="error" sx={{ mt: 1 }}>
            {messageOf(error)}
          </Alert>
        ) : !data ? (
          <Skeleton height={80} />
        ) : data.length === 0 ? (
          <Typography variant="body2" sx={{ mt: 1.5 }}>
            No changes yet.
          </Typography>
        ) : (
          <List dense aria-label="Admin activity" sx={{ maxHeight: 320, overflowY: 'auto' }}>
            {data.map((entry) => (
              <ListItem key={entry.id} disableGutters divider>
                <ListItemText
                  primary={entry.summary}
                  secondary={[
                    when.format(new Date(entry.at)),
                    entry.actor,
                    entry.garageName ?? 'All garages',
                  ].join(' · ')}
                />
              </ListItem>
            ))}
          </List>
        )}
      </CardContent>
    </Card>
  );
}
