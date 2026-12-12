import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import type { Space } from '../api/types';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { statusLabels } from '../theme';
import { watchAdded, watchRemoved } from './watchSlice';

/** For a taken space: ask to be told the moment it frees up. */
export function WatchDialog({ space, onClose }: { space: Space | null; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const watching = useAppSelector((s) =>
    space ? s.watch.watches.some((w) => w.spaceId === space.id) : false,
  );
  return (
    <Dialog open={space !== null} onClose={onClose} fullWidth maxWidth="xs">
      {space && (
        <>
          <DialogTitle>
            {space.code} is {statusLabels[space.status].toLowerCase()}
          </DialogTitle>
          <DialogContent>
            <DialogContentText>
              {watching
                ? `You will get an alert the moment ${space.code} frees up.`
                : `Get an alert the moment ${space.code} frees up, on any page of ParkPulse.`}{' '}
              To hear about it while this tab is in the background, turn on browser alerts in the
              bell menu.
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Close</Button>
            {watching ? (
              <Button
                onClick={() => {
                  dispatch(watchRemoved(space.id));
                  onClose();
                }}
              >
                Stop watching
              </Button>
            ) : (
              <Button
                variant="contained"
                onClick={() => {
                  dispatch(
                    watchAdded({ spaceId: space.id, levelId: space.levelId, code: space.code }),
                  );
                  onClose();
                }}
              >
                Notify me when free
              </Button>
            )}
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
