/**
 * The check-in page for a code, on whatever host serves the app (GitHub Pages, or localhost in
 * development). Hash routing, so it works without server rewrites.
 */
export function checkInUrl(code: string, location: Location = window.location): string {
  return `${location.origin}${location.pathname}#/check-in?code=${encodeURIComponent(code)}`;
}

/** "ABCD2345" → "ABCD-2345", easier to read out and type. */
export function formatCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/**
 * The code from a scanned QR: either a check-in URL (from our passes) or the bare code. Returns
 * null for anything else.
 */
export function codeFromScan(text: string): string | null {
  const trimmed = text.trim();
  const fromUrl = /[?&]code=([A-Za-z0-9-]+)/.exec(trimmed);
  const candidate = (fromUrl ? fromUrl[1]! : trimmed).replace(/-/g, '').toUpperCase();
  return /^[A-Z2-9]{8}$/.test(candidate) ? candidate : null;
}
