// Remembers the last plate on this device so the reserve form and lookup are pre-filled.
// Storage can be unavailable (private mode, blocked site data), so every access is guarded.
const KEY = 'parkpulse.plate';

export function readPlate(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberPlate(plate: string): void {
  try {
    localStorage.setItem(KEY, plate);
  } catch {
    // not essential
  }
}
