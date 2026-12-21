export const COMPOSER_HEIGHT_EPSILON = 0.5;

export function animateComposerHeight(region: HTMLElement, from: number, to: number, duration: number) {
  return region.animate([
    { height: `${from}px`, overflow: 'clip' },
    { height: `${to}px`, overflow: 'clip' },
  ], {
    duration,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    fill: 'backwards',
  });
}
