/**
 * Spotting a new release from an open tab. Every build gives the entry script a new hashed name
 * (assets/index-<hash>.js), so a different name in the server's index.html means a newer release.
 */

const ENTRY = /<script[^>]*type="module"[^>]*src="([^"]+)"/;

/** The entry script named by an index.html, or null if there is none. */
export function entryScript(html: string): string | null {
  return ENTRY.exec(html)?.[1] ?? null;
}

/** The entry script this page is running, as written in its index.html. */
export function runningEntry(doc: Document = document): string | null {
  return doc.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;
}

/** True when the server has a release other than the one running here. */
export async function newReleaseAvailable(
  indexUrl: string,
  running: string | null = runningEntry(),
): Promise<boolean> {
  if (!running) return false;
  try {
    const response = await fetch(indexUrl, { cache: 'no-store' });
    if (!response.ok) return false;
    const latest = entryScript(await response.text());
    return latest !== null && latest !== running;
  } catch {
    return false; // offline: nothing to compare
  }
}
