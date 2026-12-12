import { makeStore } from '../app/store';
import { space } from '../test/fixtures';
import { applySpaceUpdate, patchSpace, replaceSummary } from './liveCache';
import { parkpulseApi } from './parkpulseApi';
import type { GarageSummary, Space } from './types';

describe('applySpaceUpdate', () => {
  it('changes only the matching space', () => {
    const spaces = [space(1, 'FREE'), space(2, 'FREE')];
    const untouched = spaces[1];

    applySpaceUpdate(spaces, {
      spaceId: 1,
      code: 'L1-A01',
      status: 'OCCUPIED',
      at: '2026-12-12T09:05:00.000Z',
    });

    expect(spaces[0]).toMatchObject({
      status: 'OCCUPIED',
      statusChangedAt: '2026-12-12T09:05:00.000Z',
    });
    expect(spaces[1]).toBe(untouched);
    expect(spaces[1]?.status).toBe('FREE');
  });

  it('ignores events for spaces on other levels', () => {
    const spaces = [space(1, 'FREE')];
    applySpaceUpdate(spaces, {
      spaceId: 99,
      code: 'L2-A01',
      status: 'OCCUPIED',
      at: '2026-12-12T09:05:00.000Z',
    });
    expect(spaces[0]?.status).toBe('FREE');
  });

  it('ignores an event older than the status already shown', () => {
    const spaces = [space(1, 'OCCUPIED', { statusChangedAt: '2026-12-12T09:10:00.000Z' })];
    applySpaceUpdate(spaces, {
      spaceId: 1,
      code: 'L1-A01',
      status: 'FREE',
      at: '2026-12-12T09:05:00.000Z',
    });
    expect(spaces[0]?.status).toBe('OCCUPIED');
  });
});

describe('patching the RTK Query cache', () => {
  async function storeWith(spaces: Space[]) {
    const store = makeStore({
      connection: { mode: 'live', socket: 'connected', nextRetryAt: null },
    });
    await store.dispatch(parkpulseApi.util.upsertQueryData('getSpaces', 1, spaces));
    return store;
  }

  const cached = (store: Awaited<ReturnType<typeof storeWith>>) =>
    parkpulseApi.endpoints.getSpaces.select(1)(store.getState()).data;

  it('patches one space without refetching and keeps the other objects identical', async () => {
    const store = await storeWith([space(1, 'FREE'), space(2, 'OCCUPIED')]);
    const before = cached(store);

    store.dispatch(
      patchSpace(1, { spaceId: 2, code: 'L1-A02', status: 'FREE', at: '2026-12-12T09:30:00.000Z' }),
    );

    const after = cached(store);
    expect(after?.[1]?.status).toBe('FREE');
    expect(after?.[0]).toBe(before?.[0]); // unchanged space keeps its identity -> no re-render
    expect(after?.[1]).not.toBe(before?.[1]);
  });

  it('replaces the cached summary with a pushed one', async () => {
    const store = makeStore({
      connection: { mode: 'live', socket: 'connected', nextRetryAt: null },
    });
    const old: GarageSummary = {
      garageId: 1,
      levels: [],
      totals: { free: 10, occupied: 0, reserved: 0, total: 10 },
    };
    await store.dispatch(parkpulseApi.util.upsertQueryData('getSummary', 1, old));

    store.dispatch(
      replaceSummary({ ...old, totals: { free: 7, occupied: 2, reserved: 1, total: 10 } }),
    );

    expect(parkpulseApi.endpoints.getSummary.select(1)(store.getState()).data?.totals.free).toBe(7);
  });
});
