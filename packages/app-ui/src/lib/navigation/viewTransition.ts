/**
 * 视图之间的方向性转场。
 *
 * 原生应用里进入二级页是从右推入、返回是往右推出。这个方向不是装饰，它是
 * 用户建立「我在第几层、怎么退回去」的空间模型的主要线索；直接替换画面会
 * 让人只能靠内容反推自己在哪。
 *
 * 移动端（stacked）用推入推出表达层级，桌面端（split）左右并排本来就没有
 * 「推进一层」的隐喻，整屏横移反而笨重，所以退化成轻淡入。
 */

import {
  viewEnter as sharedViewEnter,
  viewLeave as sharedViewLeave,
  type ViewTransitionDirection,
  type ViewTransitionOptions,
} from '@ririv/shared-kit-svelte';
import type { TransitionConfig } from 'svelte/transition';
import { linear } from 'svelte/easing';
import { SPLIT_LAYOUT_MEDIA_QUERY } from '../viewport/layoutMode';

/** 两个视图在导航栈里的相对关系。 */
export type NavDirection = ViewTransitionDirection;

/** 同一次导航的视觉转场只允许由一方负责。 */
export type NavigationAnimation = 'app' | 'browser' | 'interactive';

/** 读不到 CSS 变量时的兜底时长，与 --motion-slow 一致。 */
const FALLBACK_DURATION_MS = 240;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isStackedLayout(): boolean {
  if (typeof window === 'undefined') return false;
  return !window.matchMedia(SPLIT_LAYOUT_MEDIA_QUERY).matches;
}

/**
 * 从 CSS 变量读时长，让动效节奏只有 app.css 一个出处。
 */
export function motionDurationMs(
  variable: string,
  fallback = FALLBACK_DURATION_MS,
  root: Element | null = typeof document === 'undefined' ? null : document.documentElement,
): number {
  if (!root || typeof getComputedStyle !== 'function') return fallback;
  const raw = getComputedStyle(root).getPropertyValue(variable).trim();
  if (raw.endsWith('ms')) {
    const ms = Number.parseFloat(raw);
    return Number.isFinite(ms) ? ms : fallback;
  }
  if (raw.endsWith('s')) {
    const seconds = Number.parseFloat(raw);
    return Number.isFinite(seconds) ? seconds * 1000 : fallback;
  }
  return fallback;
}

type ViewTransitionParams = {
  direction: NavDirection;
  animation?: NavigationAnimation;
  durationMs?: number;
  /**
   * 离场时是否把元素移出文档流。
   *
   * 同级互换的视图必须移出，否则两边会在 flex 行里并排把彼此挤扁；而本身
   * 就是 fixed/absolute 的浮层已经不占位，强行改写反而会破坏它自己的定位。
   */
  detach?: boolean;
  /**
   * 是否按「栈式」表达层级。默认跟随应用主布局断点；使用了别的断点的浮层
   * 需要显式传入自己的判断，否则会出现「整屏覆盖却只淡入」这类错配。
   */
  stacked?: boolean;
  clipOverlap?: boolean;
  layerStyles?: ViewTransitionOptions['layerStyles'];
};

function resolveOptions({
  direction,
  durationMs,
  detach,
  stacked,
  clipOverlap,
  layerStyles,
}: ViewTransitionParams): ViewTransitionOptions {
  return {
    direction,
    layout: (stacked ?? isStackedLayout()) ? 'stacked' : 'split',
    durationMs: prefersReducedMotion() ? 0 : (durationMs ?? motionDurationMs('--motion-slow')),
    detach,
    clipOverlap,
    layerStyles,
  };
}

/** 用于 `in:` —— 正在进入的视图。 */
export function viewEnter(node: Element, params: ViewTransitionParams): TransitionConfig {
  if (params.animation !== undefined && params.animation !== 'app') return { duration: 0 };
  return sharedViewEnter(node, resolveOptions(params));
}

/** 用于 `out:` —— 正在离开的视图。 */
export function viewLeave(node: Element, params: ViewTransitionParams): TransitionConfig {
  if (params.animation !== undefined && params.animation !== 'app') return { duration: 0 };
  return sharedViewLeave(node, resolveOptions(params));
}

export type PageTransitionParams = Pick<ViewTransitionParams, 'direction' | 'animation'> &
  Pick<ViewTransitionOptions, 'layout'> & Pick<ViewTransitionParams, 'durationMs' | 'layerStyles'>;

/** 一级入口与子页共用：窄屏滑动并裁切重叠区，宽屏只淡入新内容。 */
export function viewPageEnter(
  node: Element,
  { direction, animation = 'app', layout, durationMs, layerStyles }: PageTransitionParams,
): TransitionConfig {
  if (direction === 'none' || animation !== 'app' || prefersReducedMotion()) {
    return { duration: 0 };
  }
  if (layout === 'split') {
    return {
      duration: durationMs ?? motionDurationMs('--motion-detail-fade', 140),
      easing: linear,
      css: (t) => `opacity: ${0.65 + t * 0.35};`,
    };
  }
  return viewEnter(node, { direction, animation, durationMs, stacked: true, clipOverlap: true, layerStyles });
}

export function viewPageLeave(
  node: Element,
  { direction, animation, layout, durationMs, layerStyles }: PageTransitionParams,
): TransitionConfig {
  if (layout !== 'stacked' || direction === 'none') return { duration: 0 };
  return viewLeave(node, { direction, animation, durationMs, stacked: true, clipOverlap: true, layerStyles });
}

/** Put static styles on the shell once; keyframes only carry changing properties. */
export function shellPageTransition(
  node: Element,
  params: PageTransitionParams,
  role: 'enter' | 'leave',
): TransitionConfig {
  const transition = role === 'enter' ? viewPageEnter : viewPageLeave;
  if (params.layout !== 'stacked') return transition(node, params);
  const config = transition(node, { ...params, layerStyles: 'external' });
  if (!config.duration) return config;

  const front = params.direction === 'forward' ? role === 'enter' : role === 'leave';
  node.setAttribute('data-shell-motion-layer', `${role}-${front ? 'front' : 'back'}`);
  return config;
}

/** 只同步显露边缘，不平移需要采样壁纸的模糊层。 */
export function revealPageBackdrop(node: Element, params: PageTransitionParams): TransitionConfig {
  if (params.layout !== 'stacked') return { duration: 0 };
  const { duration, easing } = viewPageEnter(node, params);
  return {
    duration,
    easing,
    css: (_t, u) => `clip-path: inset(0 0 0 ${u * 100}%);`,
  };
}
