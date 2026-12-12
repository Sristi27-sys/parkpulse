import type { KonvaEventObject } from 'konva/lib/Node';
import { memo } from 'react';
import { Group, Rect, Text } from 'react-konva';
import type { Space } from '../api/types';

interface SpaceShapeProps {
  space: Space;
  fill: string;
  textColor: string;
  onHover: (space: Space | null, event?: KonvaEventObject<MouseEvent>) => void;
  onSelect: (space: Space) => void;
}

const ICON: Record<Space['type'], string> = { STANDARD: '', EV: '⚡', ACCESSIBLE: '♿' };

/**
 * One space. Memoised: RTK Query + Immer keep unchanged space objects identical, so when a live
 * event arrives only the shape whose space changed re-renders.
 */
export const SpaceShape = memo(function SpaceShape({
  space,
  fill,
  textColor,
  onHover,
  onSelect,
}: SpaceShapeProps) {
  const selectable = space.status === 'FREE';
  const label = space.code.slice(space.code.indexOf('-') + 1); // "L1-A07" -> "A07"
  return (
    <Group
      x={space.x}
      y={space.y}
      onMouseEnter={(e) => {
        onHover(space, e);
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = selectable ? 'pointer' : 'default';
      }}
      onMouseMove={(e) => onHover(space, e)}
      onMouseLeave={(e) => {
        onHover(null);
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'grab';
      }}
      onClick={() => selectable && onSelect(space)}
      onTap={() => selectable && onSelect(space)}
    >
      <Rect
        name="space"
        id={`space-${space.id}`}
        width={space.w}
        height={space.h}
        fill={fill}
        cornerRadius={5}
        opacity={0.92}
        shadowColor="black"
        shadowOpacity={0.15}
        shadowBlur={3}
        perfectDrawEnabled={false}
      />
      <Text
        text={label}
        width={space.w}
        y={space.h / 2 - (ICON[space.type] ? 14 : 6)}
        align="center"
        fontSize={12}
        fontStyle="bold"
        fill={textColor}
        listening={false}
      />
      {ICON[space.type] && (
        <Text
          text={ICON[space.type]}
          width={space.w}
          y={space.h / 2 + 2}
          align="center"
          fontSize={16}
          fill={textColor}
          listening={false}
        />
      )}
    </Group>
  );
});
