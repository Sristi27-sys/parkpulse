import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** The garage the live map, analytics and admin pages show; remembered between visits. */
export interface GarageState {
  garageId: number;
}

const STORAGE_KEY = 'parkpulse.garage';
export const DEFAULT_GARAGE_ID = 1;

export function loadGarageState(): GarageState {
  try {
    const id = Number(localStorage.getItem(STORAGE_KEY));
    return { garageId: Number.isInteger(id) && id > 0 ? id : DEFAULT_GARAGE_ID };
  } catch {
    return { garageId: DEFAULT_GARAGE_ID };
  }
}

export function saveGarageState(state: GarageState): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(state.garageId));
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
}

const garageSlice = createSlice({
  name: 'garage',
  initialState: (): GarageState => ({ garageId: DEFAULT_GARAGE_ID }),
  reducers: {
    garageSelected(state, action: PayloadAction<number>) {
      state.garageId = action.payload;
    },
  },
});

export const { garageSelected } = garageSlice.actions;
export const garageReducer = garageSlice.reducer;
