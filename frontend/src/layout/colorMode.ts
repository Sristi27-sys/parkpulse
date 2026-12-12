import { createContext, useContext } from 'react';

/** What the user picked: follow the operating system, or force light or dark. */
export type ColorModePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'parkpulse.colorMode';
const ORDER: ColorModePreference[] = ['system', 'light', 'dark'];

export function readColorMode(): ColorModePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return ORDER.includes(stored as ColorModePreference)
      ? (stored as ColorModePreference)
      : 'system';
  } catch {
    return 'system'; // storage blocked (private mode, sandboxed iframe)
  }
}

export function saveColorMode(mode: ColorModePreference) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Not persisted; the choice still applies until the page is reloaded.
  }
}

/** system → light → dark → system. */
export function nextColorMode(mode: ColorModePreference): ColorModePreference {
  return ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] ?? 'system';
}

export interface ColorModeState {
  mode: ColorModePreference;
  setMode: (mode: ColorModePreference) => void;
}

export const ColorModeContext = createContext<ColorModeState>({
  mode: 'system',
  setMode: () => undefined,
});

export function useColorMode(): ColorModeState {
  return useContext(ColorModeContext);
}
