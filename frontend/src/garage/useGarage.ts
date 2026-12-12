import { useGetGaragesQuery } from '../api/parkpulseApi';
import type { Garage } from '../api/types';
import { useAppSelector } from '../app/hooks';

/**
 * The chosen garage. A remembered id that no longer exists (or a demo/live mismatch) falls back
 * to the first garage, so pages always have one once the list has loaded.
 */
export function useGarage(): { garageId: number; garage: Garage | undefined; garages: Garage[] } {
  const chosen = useAppSelector((s) => s.garage.garageId);
  const { data: garages = [] } = useGetGaragesQuery();
  const garage = garages.find((g) => g.id === chosen) ?? garages[0];
  return { garageId: garage?.id ?? chosen, garage, garages };
}
