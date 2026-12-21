export type SketchPointerSample = Pick<
  PointerEvent,
  'clientX' | 'clientY' | 'pointerType' | 'timeStamp'
>;
export type SketchTextTap = { id: string; end: SketchPointerSample };

export function sketchPointerSample({
  clientX,
  clientY,
  pointerType,
  timeStamp,
}: SketchPointerSample): SketchPointerSample {
  return { clientX, clientY, pointerType, timeStamp };
}

function distance(a: SketchPointerSample, b: SketchPointerSample) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export function passedSketchDragThreshold(press: SketchPointerSample, next: SketchPointerSample) {
  return distance(press, next) > (press.pointerType === 'touch' ? 8 : 4);
}

export function isSketchTextTap(press: SketchPointerSample, end: SketchPointerSample) {
  return end.timeStamp - press.timeStamp <= 400 && !passedSketchDragThreshold(press, end);
}

export function isSketchTextDoubleTap(previous: SketchTextTap | null, next: SketchTextTap) {
  return (
    previous !== null &&
    previous.id === next.id &&
    previous.end.pointerType === next.end.pointerType &&
    next.end.timeStamp - previous.end.timeStamp <= 400 &&
    distance(previous.end, next.end) <= (next.end.pointerType === 'touch' ? 24 : 8)
  );
}
