/** Whether content owns the horizontal gesture instead of viewport navigation. */
export function ownsHorizontalTouch(target: EventTarget) {
  if (!(target instanceof Element)) return false;
  if (target.matches('input, textarea, select, [contenteditable], [role="slider"], [role="scrollbar"], [data-sketch-board], [data-arguments-swipe="revealed"]')) return true;
  const style = getComputedStyle(target);
  const touchAction = style.getPropertyValue('touch-action');
  return touchAction === 'none' || touchAction.split(' ').includes('pan-x') ||
    (target.scrollWidth - target.clientWidth > 1 && /^(auto|scroll)$/.test(style.overflowX));
}
