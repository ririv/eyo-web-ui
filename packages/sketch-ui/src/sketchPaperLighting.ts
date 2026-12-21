import type { SketchPaperFold } from './sketchPaperFold';

/** Aligns the light field to the folded paper, with its origin on the crease. */
export function sketchPaperLighting({ outerBack, normal, crease }: SketchPaperFold) {
  const { x, y } = normal;
  const depths = outerBack.map((point) => x * point.x + y * point.y - crease);
  const lateral = outerBack.map((point) => -y * point.x + x * point.y);
  const depth = Math.max(...depths);
  const left = Math.min(...lateral);
  const right = Math.max(...lateral);
  const mid = (left + right) / 2;
  const radius = (right - left) / 2;
  const field = [
    x * depth,
    y * depth,
    -y * radius,
    x * radius,
    x * crease - y * mid,
    y * crease + x * mid,
  ];
  return {
    transform: `matrix(${field.join(' ')})`,
    outline: outerBack.map((point) => `${point.x},${point.y}`).join(' '),
  };
}
