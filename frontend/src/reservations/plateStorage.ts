// Remembers the driver on this device so the reserve form is pre-filled and a repeat booking is
// one click. Storage can be unavailable (private mode, blocked site data), so every access is guarded.
const PLATE_KEY = 'parkpulse.plate';
const NAME_KEY = 'parkpulse.driverName';

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not essential
  }
}

export function readPlate(): string {
  return read(PLATE_KEY);
}

export function readDriverName(): string {
  return read(NAME_KEY);
}

export function rememberDriver(driverName: string, plate: string): void {
  write(NAME_KEY, driverName.trim());
  write(PLATE_KEY, plate);
}
