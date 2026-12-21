import { cubicInOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

/** 任务轨道整行的进出场时长。 */
export const TASK_TRACK_TRANSITION_DURATION_MS = 200;

export const TASK_PANEL_TRANSITION_DURATION_MS = 240;

/** Reveal the surface without animating its measured layout size. */
export function revealTaskPanel(
  _node: Element,
  options: { reducedMotion: boolean } & (
    | { placement: 'top'; onProgress: (progress: number) => void }
    | { placement: 'bottom' }
  ),
): TransitionConfig {
  const { placement, reducedMotion } = options;
  return {
    duration: reducedMotion ? 0 : TASK_PANEL_TRANSITION_DURATION_MS,
    easing: cubicInOut,
    tick: options.placement === 'top' ? (progress) => options.onProgress(progress) : undefined,
    css: (progress) => {
      const hidden = `${(1 - progress) * 100}%`;
      const clip = placement === 'top' ? `0 0 ${hidden} 0` : `${hidden} 0 0 0`;
      const shift = (placement === 'top' ? -12 : 12) * (1 - progress);
      return `clip-path: inset(${clip}); translate: 0 ${shift}px`;
    },
  };
}
