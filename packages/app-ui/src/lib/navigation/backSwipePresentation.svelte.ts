import { flushSync, getContext, setContext, tick } from 'svelte';
import { createBackSwipeMotion } from './backSwipeMotion';

const KEY = Symbol('backSwipePresentation');

export type BackSwipePresentation = {
  move(distance: number): void;
  settle(commit: (() => void) | null): void;
  cancel(): void;
};

type Surface = {
  node: HTMLElement;
  available(): boolean;
  begin(): BackSwipePresentation;
};

export function provideBackSwipePresentation() {
  const surfaces = new Set<Surface>();
  return setContext(KEY, {
    register(surface: Surface) {
      surfaces.add(surface);
      return () => { surfaces.delete(surface); };
    },
    begin(): BackSwipePresentation | null {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
      let target: Surface | undefined;
      for (const candidate of surfaces) {
        if (candidate.available() && (!target || target.node.contains(candidate.node))) target = candidate;
      }
      return target?.begin() ?? null;
    },
  });
}

/** Mounts the real destination only while the gesture is visible. */
export function useBackSwipeLayers(readNode: () => HTMLElement | undefined, canPreview: () => boolean) {
  const presentation = getContext<ReturnType<typeof provideBackSwipePresentation> | undefined>(KEY);
  let phase = $state<'idle' | 'preview' | 'handoff'>('idle');

  $effect(() => {
    const node = readNode();
    if (!node || !presentation) return;
    let disposeMotion: (() => void) | undefined;
    const detach = presentation.register({
      node,
      available: () => phase === 'idle' && canPreview(),
      begin() {
        const width = node.getBoundingClientRect().width;
        phase = 'preview';
        // 预览节点由 phase 的变更挂载；tick 等的是这次 DOM 更新，而不是下一次刷新。
        const motion = createBackSwipeMotion(node, width, tick());
        let open = true;
        disposeMotion = () => {
          open = false;
          motion.dispose();
          disposeMotion = undefined;
          phase = 'idle';
        };
        function finish(commit: (() => void) | null) {
          if (!open) return;
          // 移除预览层时仍由手势独占动画；恢复普通转场必须在这次 DOM 更新之后。
          flushSync(() => {
            phase = 'handoff';
            commit?.();
          });
          disposeMotion?.();
        }
        return {
          move: motion.move,
          settle(commit) {
            motion.settle(commit !== null, () => finish(commit));
          },
          cancel: () => finish(null),
        };
      },
    });
    return () => {
      detach();
      disposeMotion?.();
    };
  });

  return {
    get visible() { return phase === 'preview'; },
    get active() { return phase !== 'idle'; },
  };
}
