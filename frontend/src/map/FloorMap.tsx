import AddIcon from '@mui/icons-material/Add';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import RemoveIcon from '@mui/icons-material/Remove';
import { Box, IconButton, Paper, Tooltip, Typography, useTheme } from '@mui/material';
import Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type { Level, Space } from '../api/types';
import { since } from '../format';
import { chargerLabel, chargerStatus } from '../ev/charging';
import { useNow } from '../hooks/useNow';
import { statusColors, statusLabels } from '../theme';
import { computeLanes } from './lanes';
import type { Route } from './route';
import { SpaceShape } from './SpaceShape';

interface FloorMapProps {
  level: Level;
  spaces: Space[];
  onSelectSpace: (space: Space) => void;
  /** Drawn on top: the way from the entrance to a space. */
  route?: Route | null;
  /** False: spaces ignore hover and clicks (the map is only for looking, as in the route dialog). */
  interactive?: boolean;
}

/** Where a space sits on screen, in pixels inside the map container. */
interface Anchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const MIN_ZOOM = 0.5;
const COMPACT_WIDTH = 600;
const MAX_ZOOM = 4;

/** The level drawn to scale: lanes, then every space coloured by status. Wheel/pinch to zoom, drag to pan. */
export function FloorMap({
  level,
  spaces,
  onSelectSpace,
  route = null,
  interactive = true,
}: FloorMapProps) {
  const theme = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const width = useContainerWidth(containerRef);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState<Space | null>(null);

  const fit = width / level.width;
  // On a phone the whole level is too small to read: start at 2x showing the full height, pan sideways.
  const compact = width > 0 && width < COMPACT_WIDTH;
  const baseZoom = compact ? 2 : 1;
  const scale = fit * baseZoom * zoom;
  const height = Math.round(level.height * fit * baseZoom);
  const lanes = useMemo(() => computeLanes(level, spaces), [level, spaces]);
  const colors = statusColors[theme.palette.mode];
  const dark = theme.palette.mode === 'dark';

  const onHover = useCallback((space: Space | null) => setHover(space), []);
  // Pinned to the space, not the pointer: it stays put while the mouse moves over the space.
  const anchor: Anchor | null = hover && {
    left: offset.x + hover.x * scale,
    right: offset.x + (hover.x + hover.w) * scale,
    top: offset.y + hover.y * scale,
    bottom: offset.y + (hover.y + hover.h) * scale,
  };

  const zoomAround = (factor: number, point = { x: width / 2, y: height / 2 }) => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    // Keep the map point under `point` fixed while zooming.
    const mapX = (point.x - offset.x) / scale;
    const mapY = (point.y - offset.y) / scale;
    const nextScale = fit * baseZoom * next;
    setZoom(next);
    setOffset({ x: point.x - mapX * nextScale, y: point.y - mapY * nextScale });
  };

  const onWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const pointer = e.target.getStage()?.getPointerPosition();
    zoomAround(e.evt.deltaY < 0 ? 1.15 : 1 / 1.15, pointer ?? undefined);
  };

  const reset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <Box ref={containerRef} sx={{ position: 'relative', width: '100%', touchAction: 'none' }}>
      {width > 0 && (
        <Stage
          width={width}
          height={height}
          scaleX={scale}
          scaleY={scale}
          x={offset.x}
          y={offset.y}
          draggable
          onDragStart={() => setHover(null)}
          onDragEnd={(e) => {
            if (e.target === e.target.getStage()) setOffset({ x: e.target.x(), y: e.target.y() });
          }}
          onWheel={onWheel}
          style={{ cursor: 'grab', borderRadius: 12, overflow: 'hidden' }}
        >
          <Layer listening={false}>
            <Rect
              width={level.width}
              height={level.height}
              fill={dark ? '#232b33' : '#dfe3e8'}
              cornerRadius={8}
            />
            {lanes.entry && (
              <>
                <Rect {...rectProps(lanes.entry)} fill={dark ? '#2c3540' : '#c9ced5'} />
                <Text
                  text="ENTRY ▶"
                  x={lanes.entry.x}
                  y={level.height / 2 - 8}
                  width={lanes.entry.w}
                  align="center"
                  fontSize={13}
                  fontStyle="bold"
                  fill={dark ? '#9aa7b4' : '#59636e'}
                />
              </>
            )}
            {lanes.horizontal.map((lane) => (
              <Lane key={`${lane.x}-${lane.y}`} lane={lane} dark={dark} />
            ))}
          </Layer>
          <Layer listening={interactive}>
            {spaces.map((space) => (
              <SpaceShape
                key={space.id}
                space={space}
                fill={colors[space.status]}
                textColor="#ffffff"
                onHover={onHover}
                onSelect={onSelectSpace}
              />
            ))}
          </Layer>
          {route && (
            <RouteLayer
              route={route}
              target={spaces.find((s) => s.id === route.spaceId)}
              color={theme.palette.primary.main}
              surface={dark ? '#232b33' : '#ffffff'}
            />
          )}
        </Stage>
      )}

      <Paper
        elevation={2}
        sx={{
          position: 'absolute',
          top: 8,
          right: 8,
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 2,
        }}
      >
        <Tooltip title="Zoom in" placement="left">
          <IconButton size="small" aria-label="Zoom in" onClick={() => zoomAround(1.25)}>
            <AddIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Zoom out" placement="left">
          <IconButton size="small" aria-label="Zoom out" onClick={() => zoomAround(0.8)}>
            <RemoveIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Reset view" placement="left">
          <IconButton size="small" aria-label="Reset view" onClick={reset}>
            <CenterFocusStrongIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Paper>

      {hover && anchor && (
        <SpaceTooltip space={hover} anchor={anchor} width={width} height={height} />
      )}
      {compact && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
          Drag to pan · use + / − to zoom
          {interactive && ' · tap a green space to reserve, a taken one for an alert'}
        </Typography>
      )}
    </Box>
  );
}

/**
 * The route: a ring around the space, then a dashed line from the entrance that marches towards it
 * (still for people who prefer reduced motion), with a dot where the drive starts.
 */
function RouteLayer({
  route,
  target,
  color,
  surface,
}: {
  route: Route;
  target: Space | undefined;
  color: string;
  surface: string;
}) {
  const lineRef = useRef<Konva.Line>(null);
  useEffect(() => {
    const line = lineRef.current;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!line || reduce) return undefined;
    const animation = new Konva.Animation((frame) => {
      line.dashOffset(-((frame?.time ?? 0) / 25) % 26);
    }, line.getLayer());
    animation.start();
    return () => {
      animation.stop();
    };
  }, [route]);
  const [startX = 0, startY = 0] = route.points;
  return (
    <Layer listening={false}>
      {target && (
        <Rect
          x={target.x - 5}
          y={target.y - 5}
          width={target.w + 10}
          height={target.h + 10}
          cornerRadius={8}
          stroke={color}
          strokeWidth={4}
        />
      )}
      <Line
        points={route.points}
        stroke={surface}
        strokeWidth={10}
        lineCap="round"
        lineJoin="round"
      />
      <Line
        ref={lineRef}
        points={route.points}
        stroke={color}
        strokeWidth={6}
        lineCap="round"
        lineJoin="round"
        dash={[14, 12]}
      />
      <Circle x={startX} y={startY} radius={10} fill={color} stroke={surface} strokeWidth={3} />
    </Layer>
  );
}

/** A driving lane with a dashed centre line. */
function Lane({
  lane,
  dark,
}: {
  lane: { x: number; y: number; w: number; h: number };
  dark: boolean;
}) {
  const midY = lane.y + lane.h / 2;
  return (
    <>
      <Rect {...rectProps(lane)} fill={dark ? '#2c3540' : '#c9ced5'} />
      <Line
        points={[lane.x + 20, midY, lane.x + lane.w - 20, midY]}
        stroke={dark ? '#5d6a77' : '#ffffff'}
        strokeWidth={3}
        dash={[18, 14]}
      />
    </>
  );
}

const GAP = 6;

function SpaceTooltip({
  space,
  anchor,
  width,
  height,
}: {
  space: Space;
  anchor: Anchor;
  width: number;
  height: number;
}) {
  const now = useNow(1_000);
  // Below the space, or above it when there is no room underneath; right-aligned near the right edge.
  const above = anchor.bottom > height - 100;
  const flip = anchor.left > width - 200;
  return (
    <Paper
      role="tooltip"
      elevation={4}
      sx={{
        position: 'absolute',
        top: above ? anchor.top - GAP : anchor.bottom + GAP,
        transform: above ? 'translateY(-100%)' : undefined,
        left: flip ? undefined : Math.max(0, anchor.left),
        right: flip ? Math.max(0, width - anchor.right) : undefined,
        zIndex: 1,
        px: 1.5,
        py: 1,
        pointerEvents: 'none',
        minWidth: 160,
      }}
    >
      <Typography variant="subtitle2">{space.code}</Typography>
      <Typography variant="body2">
        {statusLabels[space.status]} · {since(space.statusChangedAt, now)}
      </Typography>
      {space.type !== 'STANDARD' && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {space.type === 'EV'
            ? `EV charger · ${chargerLabel(chargerStatus(space, now)!)}`
            : 'Accessible'}
        </Typography>
      )}
      <Typography variant="caption" color="primary" sx={{ display: 'block' }}>
        {space.status === 'FREE' ? 'Click to reserve' : 'Click for an alert when free'}
      </Typography>
    </Paper>
  );
}

function rectProps(r: { x: number; y: number; w: number; h: number }) {
  return { x: r.x, y: r.y, width: r.w, height: r.h };
}

function useContainerWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width) || 800);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
