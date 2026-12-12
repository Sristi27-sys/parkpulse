import { render, screen } from '@testing-library/react';
import Konva from 'konva';
import { level, space } from '../test/fixtures';
import { statusColors } from '../theme';
import { FloorMap } from './FloorMap';
import { computeLanes } from './lanes';

describe('computeLanes', () => {
  it('turns gaps between rows into driving lanes and leaves an entry lane on the west side', () => {
    const rowA = space(1, 'FREE', { y: 40 });
    const rowB = space(2, 'FREE', { y: 230 });
    const rowC = space(3, 'FREE', { y: 320 }); // back to back with row B: no lane between them

    const lanes = computeLanes(level, [rowA, rowB, rowC]);

    expect(lanes.horizontal).toEqual([{ x: 0, y: 130, w: expect.any(Number), h: 100 }]);
    expect(lanes.entry).toEqual({ x: 0, y: 0, w: 70, h: 640 });
  });

  it('has no lanes without spaces', () => {
    expect(computeLanes(level, [])).toEqual({ horizontal: [], entry: null });
  });
});

describe('FloorMap', () => {
  const spaces = [space(1, 'FREE'), space(2, 'OCCUPIED'), space(3, 'RESERVED', { type: 'EV' })];

  function renderMap(onSelectSpace = vi.fn()) {
    render(<FloorMap level={level} spaces={spaces} onSelectSpace={onSelectSpace} />);
    const stage = Konva.stages.at(-1);
    if (!stage) throw new Error('no Konva stage rendered');
    return { stage, onSelectSpace };
  }

  afterEach(() => {
    Konva.stages.forEach((s) => s.destroy());
  });

  it('draws every space in its status colour', () => {
    const { stage } = renderMap();
    const rects = stage.find('.space');

    expect(rects).toHaveLength(3);
    const fillOf = (id: number) => stage.findOne(`#space-${id}`)?.getAttr('fill') as string;
    expect(fillOf(1)).toBe(statusColors.light.FREE);
    expect(fillOf(2)).toBe(statusColors.light.OCCUPIED);
    expect(fillOf(3)).toBe(statusColors.light.RESERVED);
  });

  it('labels spaces and marks EV chargers', () => {
    const { stage } = renderMap();
    const texts = stage.find('Text').map((t) => t.getAttr('text') as string);
    expect(texts).toEqual(expect.arrayContaining(['A01', 'A02', 'A03', '⚡', 'ENTRY ▶']));
  });

  it('selects any space: free ones to reserve, taken ones to watch', () => {
    const { stage, onSelectSpace } = renderMap();

    stage.findOne('#space-1')?.getParent()?.fire('click');
    expect(onSelectSpace).toHaveBeenLastCalledWith(spaces[0]);

    stage.findOne('#space-2')?.getParent()?.fire('click');
    expect(onSelectSpace).toHaveBeenLastCalledWith(spaces[1]);
  });

  it('offers zoom controls', () => {
    renderMap();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset view' })).toBeInTheDocument();
  });
});
