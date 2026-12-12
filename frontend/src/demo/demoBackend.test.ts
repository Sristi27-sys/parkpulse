import type { SpaceUpdate } from '../api/types';
import { DemoBackend, type DemoResult, type DemoSeed } from './demoBackend';
import { demoBaseQuery } from './demoBaseQuery';
import { seededRandom } from './demoSimulator';
import seed from './seed.json';

// 09:30 IST: morning rush.
const START = new Date('2026-12-12T04:00:00.000Z');

function backend(now = () => START) {
  return new DemoBackend(seed as DemoSeed, now, seededRandom(1));
}

function data<T>(result: DemoResult<T>): T {
  if ('error' in result) throw new Error(`expected data, got ${JSON.stringify(result.error)}`);
  return result.data;
}

const freeSpaceId = (b: DemoBackend) => data(b.spacesOn(1)).find((s) => s.status === 'FREE')!.id;

describe('DemoBackend', () => {
  it('serves the seed: Central Plaza has two levels of 60 spaces', () => {
    const b = backend();
    expect(data(b.garages())).toHaveLength(3);
    expect(data(b.levels(1))).toHaveLength(2);
    expect(data(b.spacesOn(1))).toHaveLength(60);
    expect(data(b.summary(1)).totals.total).toBe(120);
  });

  it('reserves a free space and emits the same event shape as the server', () => {
    const b = backend();
    const events: [number, SpaceUpdate][] = [];
    b.onSpaceUpdate((levelId, update) => events.push([levelId, update]));
    const spaceId = freeSpaceId(b);

    const reservation = data(
      b.reserve({ spaceId, driverName: 'Asha', plate: 'up16 ab-1234', minutes: 30 }),
    );

    expect(reservation).toMatchObject({ status: 'ACTIVE', plate: 'UP16AB1234' });
    expect(Date.parse(reservation.expiresAt) - Date.parse(reservation.startsAt)).toBe(30 * 60_000);
    expect(events).toEqual([
      [1, { spaceId, code: expect.any(String), status: 'RESERVED', at: START.toISOString() }],
    ]);
  });

  it('refuses a second reservation for the same space with 409', () => {
    const b = backend();
    const spaceId = freeSpaceId(b);
    data(b.reserve({ spaceId, driverName: 'Asha', plate: 'UP16AB1234', minutes: 30 }));

    const second = b.reserve({ spaceId, driverName: 'Ravi', plate: 'DL01AA0001', minutes: 30 });

    expect(second).toEqual({
      error: { status: 409, data: expect.objectContaining({ title: 'Conflict' }) },
    });
  });

  it('validates like the API', () => {
    const result = backend().reserve({ spaceId: 1, driverName: '', plate: 'x', minutes: 5 });
    expect('error' in result && result.error.status).toBe(400);
    expect('error' in result && result.error.data.errors?.map((e) => e.field)).toEqual(
      expect.arrayContaining(['driverName', 'plate', 'minutes']),
    );
  });

  it('cancelling frees the space; cancelling twice is a 409', () => {
    const b = backend();
    const spaceId = freeSpaceId(b);
    const { id } = data(
      b.reserve({ spaceId, driverName: 'Asha', plate: 'UP16AB1234', minutes: 30 }),
    );

    data(b.cancel(id));

    expect(data(b.spacesOn(1)).find((s) => s.id === spaceId)?.status).toBe('FREE');
    expect(data(b.reservationsFor('UP16AB1234'))[0]?.status).toBe('CANCELLED');
    expect(b.cancel(id)).toMatchObject({ error: { status: 409 } });
  });

  it('expires reservations past their time and frees the space', () => {
    let now = START;
    const b = backend(() => now);
    data(b.updateSimulator({ enabled: false, eventsPerSecond: 2 }));
    const spaceId = freeSpaceId(b);
    data(b.reserve({ spaceId, driverName: 'Asha', plate: 'UP16AB1234', minutes: 15 }));

    now = new Date(START.getTime() + 16 * 60_000);
    b.tick();

    expect(data(b.reservationsFor('UP16AB1234'))[0]?.status).toBe('EXPIRED');
    expect(data(b.spacesOn(1)).find((s) => s.id === spaceId)?.status).toBe('FREE');
  });

  it('the simulator never parks a random car in a reserved space', () => {
    const b = backend();
    const spaceId = freeSpaceId(b);
    const { id } = data(
      b.reserve({ spaceId, driverName: 'Asha', plate: 'UP16AB1234', minutes: 120 }),
    );

    for (let i = 0; i < 400; i++) b.step();

    const reservation = data(b.reservationsFor('UP16AB1234')).find((r) => r.id === id);
    const status = data(b.spacesOn(1)).find((s) => s.id === spaceId)?.status;
    // Either still held, or its own car arrived (fulfilled) -- never taken by someone else.
    if (reservation?.status === 'ACTIVE') expect(status).toBe('RESERVED');
    else expect(reservation?.status).toBe('FULFILLED');
  });

  it('keeps a new reservation RESERVED: its car only arrives after the 5-minute drive', () => {
    let now = START;
    const b = backend(() => now);
    const spaceId = freeSpaceId(b);
    const { id } = data(
      b.reserve({ spaceId, driverName: 'Asha', plate: 'UP16AB1234', minutes: 30 }),
    );
    const statusOf = () => ({
      reservation: data(b.reservationsFor('UP16AB1234')).find((r) => r.id === id)?.status,
      space: data(b.spacesOn(1)).find((s) => s.id === spaceId)?.status,
      reservedCount: data(b.summary(1)).totals.reserved,
    });

    for (let i = 0; i < 400; i++) b.step(); // a busy rush hour, all within the first minutes
    expect(statusOf()).toEqual({ reservation: 'ACTIVE', space: 'RESERVED', reservedCount: 1 });

    now = new Date(START.getTime() + 6 * 60_000);
    for (let i = 0; i < 400 && statusOf().reservation === 'ACTIVE'; i++) b.step();
    expect(statusOf()).toMatchObject({ reservation: 'FULFILLED', space: 'OCCUPIED' });
  });

  it('runs the configured number of events per second', () => {
    const b = backend();
    data(b.updateSimulator({ enabled: true, eventsPerSecond: 4 }));
    const listener = vi.fn();
    b.onSpaceUpdate(listener);

    for (let i = 0; i < 4; i++) b.tick(); // 1 second

    expect(listener.mock.calls.length).toBeLessThanOrEqual(4);
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(3); // an event can be a no-op
  });

  it('returns null for hours that have not happened yet', () => {
    const hourly = data(backend().hourly(1, '2026-12-12')); // START is 09:30 IST
    expect(hourly.overall.hours[8]?.occupancyPercent).not.toBeNull();
    expect(hourly.overall.hours[10]?.occupancyPercent).toBeNull();
    expect(hourly.levels).toHaveLength(2);
  });
});

describe('demoBaseQuery', () => {
  it('routes API requests to the demo backend', () => {
    const b = backend();
    expect(data(demoBaseQuery(b, '/api/garages/1/levels') as DemoResult<unknown[]>)).toHaveLength(
      2,
    );
    expect(
      data(
        demoBaseQuery(b, { url: '/api/reservations', params: { plate: 'NONE1' } }) as DemoResult<
          unknown[]
        >,
      ),
    ).toEqual([]);
    expect(demoBaseQuery(b, { url: '/api/unknown' })).toMatchObject({ error: { status: 404 } });
  });
});

describe('DemoBackend booking ahead', () => {
  const at = (ms: number) => new Date(START.getTime() + ms).toISOString();
  const HOUR = 60 * 60_000;

  it('schedules a later slot without holding the space, and refuses an overlap', () => {
    const b = backend();
    const spaceId = freeSpaceId(b);
    const booking = data(
      b.reserve({
        spaceId,
        driverName: 'Asha',
        plate: 'UP16AB1234',
        minutes: 60,
        startsAt: at(3 * HOUR),
      }),
    );

    expect(booking.status).toBe('SCHEDULED');
    expect(data(b.spacesOn(1)).find((s) => s.id === spaceId)?.status).toBe('FREE');
    expect(data(b.slots(spaceId))).toEqual([
      { startsAt: at(3 * HOUR), expiresAt: at(4 * HOUR), status: 'SCHEDULED' },
    ]);

    const clash = b.reserve({
      spaceId,
      driverName: 'Ravi',
      plate: 'DL01AA0001',
      minutes: 60,
      startsAt: at(3.5 * HOUR),
    });
    expect('error' in clash && clash.error.status).toBe(409);
    expect('error' in clash && clash.error.data.detail).toMatch(/already booked from/);
  });

  it('holds the space shortly before the slot, or moves the booking if a car is there', () => {
    let now = START;
    const b = new DemoBackend(seed as DemoSeed, () => now, seededRandom(1));
    const [first, second] = data(b.spacesOn(1)).filter((s) => s.status === 'FREE');
    const onTime = data(
      b.reserve({
        spaceId: first!.id,
        driverName: 'A',
        plate: 'UP16AB1234',
        minutes: 30,
        startsAt: at(HOUR),
      }),
    );
    const displaced = data(
      b.reserve({
        spaceId: second!.id,
        driverName: 'R',
        plate: 'DL01AA0001',
        minutes: 30,
        startsAt: at(HOUR),
      }),
    );
    // Park a car in the second space (as the simulator would).
    (b as unknown as { spaces: Map<number, { status: string }> }).spaces.get(second!.id)!.status =
      'OCCUPIED';

    now = new Date(START.getTime() + HOUR - 5 * 60_000); // 5 minutes before the slot
    b.holdDue(now);

    const mine = (id: number) =>
      data(b.reservationsFor(id === onTime.id ? 'UP16AB1234' : 'DL01AA0001')).find(
        (r) => r.id === id,
      )!;
    expect(mine(onTime.id)).toMatchObject({
      status: 'ACTIVE',
      spaceId: first!.id,
      movedFromCode: null,
    });
    expect(mine(displaced.id)).toMatchObject({ status: 'ACTIVE', movedFromCode: second!.code });
    expect(mine(displaced.id).spaceId).not.toBe(second!.id);
  });

  it('expires a scheduled booking that never started and cancels one without touching the space', () => {
    let now = START;
    const b = new DemoBackend(seed as DemoSeed, () => now, seededRandom(1));
    const spaceId = freeSpaceId(b);
    const later = data(
      b.reserve({
        spaceId,
        driverName: 'A',
        plate: 'UP16AB1234',
        minutes: 30,
        startsAt: at(2 * HOUR),
      }),
    );
    const held = data(b.reserve({ spaceId, driverName: 'B', plate: 'DL01AA0001', minutes: 30 }));
    expect(data(b.cancel(later.id))).toBeNull();
    expect(data(b.spacesOn(1)).find((s) => s.id === spaceId)?.status).toBe('RESERVED');

    const another = data(
      b.reserve({
        spaceId,
        driverName: 'C',
        plate: 'KA01AA0001',
        minutes: 30,
        startsAt: at(3 * HOUR),
      }),
    );
    expect(held.status).toBe('ACTIVE');
    now = new Date(START.getTime() + 4 * HOUR);
    b.tick();
    expect(data(b.reservationsFor('KA01AA0001')).find((r) => r.id === another.id)?.status).not.toBe(
      'SCHEDULED',
    );
  });
});
