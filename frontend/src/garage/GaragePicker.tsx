import { MenuItem, TextField } from '@mui/material';
import { useAppDispatch } from '../app/hooks';
import { garageSelected } from './garageSlice';
import { useGarage } from './useGarage';

/** Switches every garage-specific page to another garage. */
export function GaragePicker() {
  const dispatch = useAppDispatch();
  const { garageId, garages } = useGarage();
  if (garages.length < 2) return null;
  return (
    <TextField
      select
      size="small"
      label="Garage"
      value={garageId}
      onChange={(e) => dispatch(garageSelected(Number(e.target.value)))}
      sx={{ minWidth: 220 }}
    >
      {garages.map((g) => (
        <MenuItem key={g.id} value={g.id}>
          {g.name}, {g.city}
        </MenuItem>
      ))}
    </TextField>
  );
}
