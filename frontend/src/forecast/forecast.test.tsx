import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import type { Space } from '../api/types';
import { makeStore } from '../app/store';
import { DemoBackend, type DemoResult, type DemoSeed } from '../demo/demoBackend';
import seed from '../demo/seed.json';
import { chargerLabel, chargerStatus, CHARGER_KW } from '../ev/charging';
import { EvChargers } from '../ev/EvChargers';
import { busiest, forecast } from './forecaster';

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

/** 20% overnight, `busy`% from 09:00 to 18:59: the same fixture as the API's test. */
const day = (busy: number) => Array.from({ length: 24 }, (_, h) => (h >= 9 && h < 19 ? busy : 20));

describe('forecast (same results as the API)', () => {
  it('follows the usual pattern, with the range of past days', () => {
    const points = forecast([day(70), day(90)], 7, 20, 3);
    expect(points.map((p) => p.hour)).toEqual([8, 9, 10]);
    expect(points[1]).toEqual({ hour: 9, percent: 80, low: 70, high: 90 });
  });

  it('carries a busier than usual day over, fading by 0.7 an hour', () => {
    expect(forecast([day(80), day(80)], 7, 50, 3).map((p) => p.percent)).toEqual([41, 94.7, 90.3]);
  });

  it('assumes things stay as they are without history', () => {
    const unknown = Array.from({ length: 24 }, () => null);
    expect(forecast([unknown], 23, 42.5, 2)).toEqual([
      { hour: 0, percent: 42.5, low: 42.5, high: 42.5 },
      { hour: 1, percent: 42.5, low: 42.5, high: 42.5 },
    ]);
    expect(busiest([{ percent: 3 }, { percent: 9 }, { percent: 5 }])).toEqual({ percent: 9 });
  });

  it('is served by the demo backend for every garage', () => {
    const b = new DemoBackend(seed as DemoSeed, () => new Date('2026-12-12T08:30:00Z'));
    const result = data(b.forecast(2, 12));
    expect(result.hours).toHaveLength(12);
    expect(result.basedOnDays).toBe(7);
    expect(Date.parse(result.hours[1]!.startsAt) - Date.parse(result.hours[0]!.startsAt)).toBe(
      3_600_000,
    );
    expect(result.hours.every((h) => h.low <= h.percent && h.percent <= h.high)).toBe(true);
    expect('error' in b.forecast(2, 30)).toBe(true);
  });
});

describe('EV chargers', () => {
  const arrived = '2026-12-12T10:00:00Z';
  const bay = (status: Space['status']): Space => ({
    id: 42,
    levelId: 1,
    code: 'L1-D13',
    x: 0,
    y: 0,
    w: 52,
    h: 90,
    type: 'EV',
    status,
    statusChangedAt: arrived,
  });

  it('charges a parked car at 7.4 kW until the battery is full', () => {
    const start = chargerStatus(bay('OCCUPIED'), Date.parse(arrived))!;
    const hourLater = chargerStatus(bay('OCCUPIED'), Date.parse(arrived) + 3_600_000)!;
    const dayLater = chargerStatus(bay('OCCUPIED'), Date.parse(arrived) + 24 * 3_600_000)!;

    expect(start.state).toBe('charging');
    expect(hourLater.session!.kwhDelivered).toBe(CHARGER_KW);
    expect(hourLater.session!.percent).toBeGreaterThan(start.session!.percent);
    expect(dayLater.state).toBe('charged');
    expect(dayLater.session!.percent).toBe(100);
    expect(chargerLabel(dayLater)).toBe('Charged, ready to go');
  });

  it('shows free and reserved bays, and ignores other spaces', () => {
    expect(chargerLabel(chargerStatus(bay('FREE'), 0)!)).toBe('Available');
    expect(chargerLabel(chargerStatus(bay('RESERVED'), 0)!)).toBe('Reserved');
    expect(chargerStatus({ ...bay('OCCUPIED'), type: 'STANDARD' }, 0)).toBeNull();
  });

  it('lists the level’s EV bays with their sessions', () => {
    render(
      <Provider store={makeStore()}>
        <EvChargers
          spaces={[
            bay('OCCUPIED'),
            { ...bay('FREE'), id: 43, code: 'L1-D14' },
            { ...bay('FREE'), id: 1, code: 'L1-A01', type: 'STANDARD' },
          ]}
        />
      </Provider>,
    );
    expect(screen.getByText('1 of 2 free · 7.4 kW')).toBeInTheDocument();
    expect(screen.getByText('L1-D14')).toBeInTheDocument();
    expect(screen.queryByText('L1-A01')).not.toBeInTheDocument();
    expect(screen.getByLabelText('L1-D13 battery')).toBeInTheDocument();
  });
});
