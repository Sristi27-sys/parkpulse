import { useAppSelector } from '../app/hooks';
import { selectSession, type Session } from './authSlice';

/** The signed-in session for the backend in use, or null for a guest. */
export function useSession(): Session | null {
  return useAppSelector((state) => selectSession(state));
}
