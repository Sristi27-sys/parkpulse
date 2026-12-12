import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UpdateNotice } from './UpdateNotice';
import { entryScript, newReleaseAvailable, runningEntry } from './updateCheck';

const page = (entry: string) =>
  `<!doctype html><html><head><script type="module" crossorigin src="${entry}"></script></head></html>`;

function serve(html: string) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(html, { status: 200 }));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.head.querySelectorAll('script').forEach((s) => s.remove());
});

describe('update check', () => {
  it('reads the entry script from index.html and from the page', () => {
    expect(entryScript(page('/parkpulse/assets/index-abc.js'))).toBe(
      '/parkpulse/assets/index-abc.js',
    );
    expect(entryScript('<html></html>')).toBeNull();

    const script = document.createElement('script');
    script.type = 'module';
    script.setAttribute('src', '/parkpulse/assets/index-abc.js');
    document.head.append(script);
    expect(runningEntry()).toBe('/parkpulse/assets/index-abc.js');
  });

  it('finds a new release only when the entry script changed', async () => {
    serve(page('/assets/index-new.js'));
    await expect(newReleaseAvailable('/index.html', '/assets/index-old.js')).resolves.toBe(true);
    serve(page('/assets/index-old.js'));
    await expect(newReleaseAvailable('/index.html', '/assets/index-old.js')).resolves.toBe(false);
  });

  it('stays quiet when offline or in development', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    await expect(newReleaseAvailable('/index.html', '/assets/index-old.js')).resolves.toBe(false);
    await expect(newReleaseAvailable('/index.html', null)).resolves.toBe(false);
  });

  it('offers a reload once a new release is out', async () => {
    vi.useFakeTimers();
    const script = document.createElement('script');
    script.type = 'module';
    script.setAttribute('src', '/assets/index-old.js');
    document.head.append(script);
    serve(page('/assets/index-new.js'));

    render(<UpdateNotice enabled intervalMs={1000} />);
    expect(screen.queryByText(/new version/i)).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText('A new version of ParkPulse is out.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });
});
