import { render, screen, within } from '@testing-library/react';
import Konva from 'konva';
import { Provider } from 'react-redux';
import type { Level, Space } from '../api/types';
import { makeStore } from '../app/store';
import { wentDemo } from '../connection/connectionSlice';
import seed from '../demo/seed.json';
import { computeLanes } from './lanes';
import { routeTo } from './route';
import { RouteDialog } from './RouteDialog';

const levels = seed.levels as Level[];
const spacesOf = (levelId: number) => (seed.spaces as Space[]).filter((s) => s.levelId === levelId);
const level1 = levels.find((l) => l.id === 1)!;
const lanes1 = computeLanes(level1, spacesOf(1));
const code = (c: string) => spacesOf(1).find((s) => s.code === c)!;

describe('routeTo', () => {
  it('drives from the entrance down the entry lane, along the aisle and into the space', () => {
    const route = routeTo(level1, lanes1, code('L1-B04'))!;
    const target = code('L1-B04');
    const entry = lanes1.entry!;

    // Entrance (west lane, just below its label) → aisle centre → under the space → its door.
    expect(route.points.slice(0, 2)).toEqual([entry.x + entry.w / 2, level1.height / 2 + 24]);
    expect(route.points.slice(-2)).toEqual([target.x + target.w / 2, target.y]);
    expect(route.steps).toEqual([
      'From the entrance, follow the entry lane to the first aisle and turn right.',
      expect.stringMatching(/^Drive about \d+ m along the aisle\.$/),
      'L1-B04 is on your right.',
    ]);
  });

  it('uses the aisle each row opens onto: rows back to back face opposite aisles', () => {
    const side = (c: string) => routeTo(level1, lanes1, code(c))!.steps;
    expect(side('L1-A07')).toContain('L1-A07 is on your left.');
    expect(side('L1-A07')[0]).toContain('first aisle');
    expect(side('L1-C07')).toContain('L1-C07 is on your left.');
    expect(side('L1-C07')[0]).toContain('second aisle');
    expect(side('L1-D07')).toContain('L1-D07 is on your right.');
  });

  it('is longer for spaces further from the entrance, in steps of 5 m', () => {
    const near = routeTo(level1, lanes1, code('L1-B01'))!.metres;
    const far = routeTo(level1, lanes1, code('L1-B15'))!.metres;
    expect(far).toBeGreaterThan(near);
    expect(far % 5).toBe(0);
  });

  it('starts with the ramp on upper levels', () => {
    const level2 = levels.find((l) => l.id === 2)!;
    const space = spacesOf(2)[20]!;
    const route = routeTo(level2, computeLanes(level2, spacesOf(2)), space)!;
    expect(route.steps[0]).toBe('Take the ramp up to Level 2.');
  });

  it('has nothing to show on a level without aisles', () => {
    expect(routeTo(level1, { horizontal: [], entry: null }, code('L1-A01'))).toBeNull();
  });
});

describe('RouteDialog', () => {
  it('shows the floor map with the route and the directions', async () => {
    const store = makeStore();
    store.dispatch(wentDemo({ nextRetryAt: null }));
    const target = code('L1-B04');
    render(
      <Provider store={store}>
        <RouteDialog
          target={{ spaceId: target.id, spaceCode: target.code, levelId: 1 }}
          onClose={() => undefined}
        />
      </Provider>,
    );

    const directions = await screen.findByRole('list', { name: 'Directions' });
    expect(within(directions).getAllByRole('listitem').at(-1)).toHaveTextContent(
      'L1-B04 is on your right.',
    );
    expect(screen.getByText(/Level 1 · about \d+ m from the entrance/)).toBeInTheDocument();
    // The route layer sits above the spaces and ignores the pointer.
    const stage = Konva.stages.at(-1)!;
    expect(stage.getLayers()).toHaveLength(3);
    expect(stage.getLayers()[1]?.listening()).toBe(false);
  });
});
