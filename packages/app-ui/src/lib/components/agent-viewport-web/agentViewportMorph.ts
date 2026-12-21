import { cubicInOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export type AgentViewportMorphParams = {
  key: string;
  /** 已由别的动画（例如拖动预览）完成了这次形变时传 true，配对双方都直接切换。 */
  instant?: boolean;
};

export type AgentViewportMorphTransition = (
  node: HTMLElement,
  params: AgentViewportMorphParams,
) => () => TransitionConfig;

export const AGENT_VIEWPORT_CONTROL_MORPH_KEY = 'agent-viewport-control';
export const AGENT_VIEWPORT_CONTROL_MORPH_DURATION_MS = 230;

type Rect = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

/** 内容始终等比缩放；末段裁剪外壳收拢，不挤压文字。progress=1 是完整浮窗。 */
export function viewportMorphFrame(window: Rect, icon: Rect, progress: number) {
  const collapsedScale = Math.max(icon.width / window.width, icon.height / window.height);
  const scale = collapsedScale + (1 - collapsedScale) * progress;
  const dx = icon.left + icon.width / 2 - window.left - window.width / 2;
  const dy = icon.top + icon.height / 2 - window.top - window.height / 2;
  const closing = 1 - progress;
  const rounding = 1 - smooth(progress / 0.35);
  return {
    scale,
    x: dx * closing,
    // 纵向稍晚收拢，形成柔和弧线；起点、终点精确对齐。
    y: dy * closing * closing,
    insetX: Math.max(0, (window.width - icon.width / collapsedScale) / 2) * rounding,
    insetY: Math.max(0, (window.height - icon.height / collapsedScale) / 2) * rounding,
    radius: 24 + (Math.min(window.width, window.height) / 2 - 24) * rounding,
    opacity: smooth(progress / 0.2),
    iconOpacity: 1 - smooth(progress / 0.25),
  };
}

/** 首次挂载没有配对节点，不凭空执行最小化动画。 */
export function createAgentViewportMorph(): [
  AgentViewportMorphTransition,
  AgentViewportMorphTransition,
] {
  type Party = { node: HTMLElement; instant: boolean };
  const leaving = new Map<string, Party>();
  const entering = new Map<string, Party>();
  function transition(
    own: Map<string, Party>,
    other: Map<string, Party>,
  ): AgentViewportMorphTransition {
    return (node, { key, instant = false }) => {
      own.set(key, { node, instant });
      // Svelte 可能多次读取同一过渡的配置，只配对一次，否则后一次会把配对记录删掉。
      let config: TransitionConfig | null = null;
      return () => (config ??= resolve());
      function resolve(): TransitionConfig {
        const party = other.get(key);
        if (!party) {
          own.delete(key);
          return { duration: 0 };
        }
        other.delete(key);
        if (instant || party.instant) return { duration: 0 };
        const counterpart = party.node;
        const isWindow = node.dataset.agentViewportMorph === 'window';
        const windowRect = (isWindow ? node : counterpart).getBoundingClientRect();
        const iconRect = (isWindow ? counterpart : node).getBoundingClientRect();
        return {
          duration: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 0
            : AGENT_VIEWPORT_CONTROL_MORPH_DURATION_MS,
          easing: cubicInOut,
          css: (t) => {
            const frame = viewportMorphFrame(windowRect, iconRect, isWindow ? t : 1 - t);
            if (!isWindow)
              return `opacity: ${frame.iconOpacity}; transform: scale(${0.8 + frame.iconOpacity * 0.2}); pointer-events: none;`;
            return `transform-origin: center; transform: translate(${frame.x}px, ${frame.y}px) scale(${frame.scale});
              clip-path: inset(${frame.insetY}px ${frame.insetX}px round ${frame.radius}px);
              opacity: ${frame.opacity}; pointer-events: none;`;
          },
        };
      }
    };
  }
  return [transition(leaving, entering), transition(entering, leaving)];
}
