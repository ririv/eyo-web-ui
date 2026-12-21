import { Arrow } from 'konva/lib/shapes/Arrow';
import { Ellipse } from 'konva/lib/shapes/Ellipse';
import { Line } from 'konva/lib/shapes/Line';
import { Path } from 'konva/lib/shapes/Path';
import { Rect } from 'konva/lib/shapes/Rect';
import { Text } from 'konva/lib/shapes/Text';
import { STANDARD_INK_WIDTH, inkOutline, shapeBounds, type Mark } from './sketchDocument';
import { SKETCH_TEXT_FAMILY, SKETCH_TEXT_LINE_HEIGHT } from './sketchTextFrame';

/** Renders the same mark geometry for live preview, eraser hit testing and export. */
export function sketchMarkNode(mark: Mark, complete: boolean) {
  if (mark.type === 'pen') {
    return new Line({
      id: mark.id,
      points: inkOutline(mark, complete),
      closed: true,
      fill: mark.color,
    });
  }
  if (mark.type === 'text') {
    return new Text({
      id: mark.id,
      x: mark.at[0],
      y: mark.at[1],
      text: mark.text,
      fontSize: mark.fontSize,
      fill: mark.color,
      fontFamily: SKETCH_TEXT_FAMILY,
      lineHeight: SKETCH_TEXT_LINE_HEIGHT,
      wrap: 'none',
    });
  }
  const strokeWidth = mark.width ?? STANDARD_INK_WIDTH;
  const style = {
    id: mark.id,
    stroke: mark.color,
    strokeWidth,
    lineCap: 'round' as const,
    lineJoin: 'round' as const,
    hitStrokeWidth: Math.max(strokeWidth, 16),
  };
  const endpoints = [mark.from[0], mark.from[1], mark.to[0], mark.to[1]];
  const { x, y, width, height } = shapeBounds(mark.from, mark.to);

  switch (mark.type) {
    case 'line':
      return new Line({ ...style, points: endpoints });
    case 'arrow':
    case 'doubleArrow':
      return new Arrow({
        ...style,
        points: endpoints,
        fill: mark.color,
        pointerLength: Math.max(14, strokeWidth * 1.8),
        pointerWidth: Math.max(13, strokeWidth * 1.5),
        pointerAtBeginning: mark.type === 'doubleArrow',
      });
    case 'rectangle':
      return new Rect({ ...style, x, y, width, height });
    case 'ellipse':
      return new Ellipse({
        ...style,
        x: x + width / 2,
        y: y + height / 2,
        radiusX: width / 2,
        radiusY: height / 2,
      });
    case 'triangle':
      return new Line({
        ...style,
        x,
        y,
        closed: true,
        points: [width / 2, 0, width, height, 0, height],
      });
    case 'diamond':
      return new Line({
        ...style,
        x,
        y,
        closed: true,
        points: [width / 2, 0, width, height / 2, width / 2, height, 0, height / 2],
      });
    case 'star': {
      const points = Array.from({ length: 10 }, (_, index) => {
        const angle = (index * Math.PI) / 5 - Math.PI / 2;
        const radius = index % 2 === 0 ? 0.5 : 0.22;
        return [
          (0.5 + radius * Math.cos(angle)) * width,
          (0.5 + radius * Math.sin(angle)) * height,
        ];
      }).flat();
      return new Line({ ...style, x, y, closed: true, points });
    }
    case 'heart': {
      const p = (sx: number, sy: number) => [sx * width, sy * height].join(' ');
      const data = [
        'M',
        p(0.5, 0.96),
        'C',
        p(0.37, 0.81),
        p(0, 0.53),
        p(0.02, 0.27),
        'C',
        p(0.03, 0.03),
        p(0.34, -0.07),
        p(0.5, 0.18),
        'C',
        p(0.66, -0.07),
        p(0.97, 0.03),
        p(0.98, 0.27),
        'C',
        p(1, 0.53),
        p(0.63, 0.81),
        p(0.5, 0.96),
        'Z',
      ].join(' ');
      return new Path({ ...style, x, y, data });
    }
  }
}
