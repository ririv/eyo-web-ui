type Bounds = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

export type FloatingSurfacePlacement = Readonly<{
  side: 'above' | 'below';
  left: number;
  edge: number;
  width: number;
  maxHeight: number;
  arrow: number;
}>;

/** Place a compact surface next to the visible part of its anchor. */
export function placeFloatingSurface(frame: Bounds, anchor: Bounds): FloatingSurfacePlacement | null {
  const width = Math.min(420, (frame.right - frame.left) * .9);
  const maxHeight = Math.min(500, (frame.bottom - frame.top) * .7);
  if (width <= 0 || maxHeight <= 0 || anchor.left >= frame.right || anchor.right <= frame.left ||
      anchor.top >= frame.bottom || anchor.bottom <= frame.top) return null;

  const gap = 10;
  const above = anchor.top - frame.top - gap;
  const below = frame.bottom - anchor.bottom - gap;
  const side = above >= maxHeight || above >= below ? 'above' : 'below';
  const room = side === 'above' ? above : below;
  if (room <= 0) return null;

  const x = (Math.max(anchor.left, frame.left) + Math.min(anchor.right, frame.right)) / 2;
  const left = Math.min(frame.right - width, Math.max(frame.left, x - width / 2));
  const corner = Math.min(22, width / 2);
  return {
    side, left: left - frame.left, width,
    edge: side === 'above' ? frame.bottom - (anchor.top - gap) : anchor.bottom + gap - frame.top,
    maxHeight: Math.min(maxHeight, room),
    arrow: Math.min(width - corner, Math.max(corner, x - left)),
  };
}
