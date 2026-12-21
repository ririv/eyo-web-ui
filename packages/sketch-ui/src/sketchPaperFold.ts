export type FoldPoint = { x: number; y: number };
export type FoldPage = { width: number; height: number; corner: FoldPoint };
type Transform = [a: number, b: number, c: number, d: number, e: number, f: number];

const projection = (a: FoldPoint, b: FoldPoint) => a.x * b.x + a.y * b.y;
const rectangle = (left: number, bottom: number, right: number) => [
  { x: left, y: bottom },
  { x: left, y: 0 },
  { x: right, y: 0 },
  { x: right, y: bottom },
];

function clip(sheet: readonly FoldPoint[], signed: (p: FoldPoint) => number) {
  const points: FoldPoint[] = [];
  for (let i = 0; i < sheet.length; i++) {
    const a = sheet[i];
    const b = sheet[(i + 1) % sheet.length];
    const start = signed(a);
    const end = signed(b);
    if (start >= 0) points.push(a);
    if (start >= 0 === end >= 0) continue;
    const t = start / (start - end);
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return points;
}

function reflect(normal: FoldPoint, crease: number, scale: number, offset: number): Transform {
  const { x, y } = normal;
  const k = 1 + scale;
  const cross = -k * x * y;
  const shift = k * crease + offset;
  return [1 - k * x * x, cross, cross, 1 - k * y * y, x * shift, y * shift];
}

export function projectPaperPoint([a, b, c, d, e, f]: Transform, { x, y }: FoldPoint): FoldPoint {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

/** Keeps the fold on the perpendicular bisector of the grabbed corner and its dragged position. */
export function makeSketchPaperFold(page: FoldPage, lift: FoldPoint, turn: number) {
  const reach = Math.hypot(lift.x, lift.y);
  if (reach < 0.5) return null;
  const normal = { x: lift.x / reach, y: lift.y / reach };
  const extent = Math.max(
    ...rectangle(0, page.height, page.width).map((p) => projection(p, normal)),
  );
  const start = projection(page.corner, normal) + reach / 2;
  const crease = start + (Math.max(extent + 1, start) - start) * turn;
  // 拖动时以安全区的可触摸纸角起折，松手后才让折痕带过外侧留白。
  const inset = 1 - Math.min(1, turn * 4);
  const sheet = rectangle(
    page.corner.x * inset,
    page.height - (page.height - page.corner.y) * inset,
    page.width,
  );
  const depthOf = (p: FoldPoint) => crease - projection(p, normal);
  const folded = clip(sheet, depthOf);
  if (folded.length < 3) return null;

  const outline = folded.map(({ x, y }) => `${x.toFixed(3)}px ${y.toFixed(3)}px`);
  const frontClip = `polygon(evenodd, 0 100%, 0 0, 100% 0, 100% 100%, 0 100%, ${outline.join(', ')}, ${outline[0]})`;
  // 只在折痕附近轻微压缩再展开；其余纸面照常翻转，抓住的角仍在手指下面。
  const bend = Math.min(6, reach / 4);
  const flat = reflect(normal, crease, 1, 0);
  const outerBack = folded.map((p) => projectPaperPoint(flat, p));
  const bands = [
    { from: 0, to: bend, scale: 0.8, offset: 0 },
    { from: bend, to: 2 * bend, scale: 1.2, offset: -0.4 * bend },
    { from: 2 * bend, to: Infinity, scale: 1, offset: 0 },
  ].flatMap(({ from, to, scale, offset }) => {
    const source = clip(
      clip(folded, (p) => depthOf(p) - from),
      (p) => to - depthOf(p),
    );
    if (source.length < 3) return [];
    const transform = reflect(normal, crease, scale, offset);
    return [{ transform, outline: source.map((p) => projectPaperPoint(transform, p)) }];
  });

  return { frontClip, normal, crease, bend, outerBack, bands };
}

export type SketchPaperFold = NonNullable<ReturnType<typeof makeSketchPaperFold>>;
