import { installIosKeyboardMotion } from './iosKeyboardMotion';
import type { KeyboardMotionScope } from './chatKeyboardTargets';
import { COMPOSER_SAFE_BOTTOM } from './iosKeyboardSafeArea';
import { createAndroidChatKeyboardMotion } from './androidChatKeyboardMotion';
import type { ImeTiming } from './androidImeTimeline';

export const APP_VISUAL_VIEWPORT_CHANGE_EVENT = 'app:visual-viewport-change';
const VISUAL_VIEWPORT_MATCH_TOLERANCE = 2;

export type ViewportGeometry =
  | { type: 'layout'; height: number; top: 0 }
  | { type: 'visual'; height: number; top: number };

type ViewportScope = 'visible' | 'shell' | 'sidebar';
type HostViewportLayout =
  | { type: 'shell' }
  | { type: 'shell-motion'; viewportHeight: number; timing: ImeTiming }
  | { type: 'sidebar'; shellHeight: number };

type ViewportGeometrySource =
  | { type: 'browser' }
  | { type: 'host'; height: number; layout: HostViewportLayout }
  | { type: 'nativeFloating' };

let source: ViewportGeometrySource = { type: 'browser' };
const sourceListeners = new Set<() => void>();
const viewportScopes = ['shell', 'sidebar', 'visible'] as const;
type GeometryListener = (geometry: ViewportGeometry) => void;
const geometryListeners: Record<ViewportScope, Set<GeometryListener>> = {
  shell: new Set(), sidebar: new Set(), visible: new Set(),
};

export function readViewportGeometry(scope: ViewportScope = 'visible'): ViewportGeometry {
  if (source.type === 'host') {
    if (source.layout.type === 'sidebar') {
      const height = scope === 'shell' ? source.layout.shellHeight : source.height;
      return { type: 'visual', height, top: 0 };
    }
    if (scope !== 'sidebar') return { type: 'visual', height: source.height, top: 0 };
  }
  // 侧栏局部避让只在宿主明确分配给侧栏时使用，否则由原有布局决定。
  if (scope === 'sidebar') return { type: 'layout', height: window.innerHeight, top: 0 };
  const viewport = window.visualViewport;
  if (!viewport || viewport.height >= window.innerHeight - VISUAL_VIEWPORT_MATCH_TOLERANCE) {
    return { type: 'layout', height: window.innerHeight, top: 0 };
  }
  return { type: 'visual', height: viewport.height, top: viewport.offsetTop };
}

export function subscribeViewportGeometry(listener: GeometryListener, scope: ViewportScope = 'visible') {
  const listeners = geometryListeners[scope];
  listeners.add(listener);
  listener(readViewportGeometry(scope));
  return () => {
    listeners.delete(listener);
  };
}

/** 只写需要视口布局的元素；不能把逐帧尺寸放进会被整棵 DOM 继承的 CSS 变量。 */
function viewportStyle(element: HTMLElement) {
  const previousHeight = element.style.height;
  const previousTop = element.style.top;
  return {
    apply(geometry: ViewportGeometry) {
      const height = geometry.type === 'visual' ? `${geometry.height}px` : '';
      const top = geometry.type === 'visual' ? `${geometry.top}px` : '';
      if (element.style.height !== height) element.style.height = height;
      if (element.style.top !== top) element.style.top = top;
    },
    destroy() {
      element.style.height = previousHeight;
      element.style.top = previousTop;
    },
  };
}

export function viewportLayout(element: HTMLElement, scope: ViewportScope = 'visible') {
  const style = viewportStyle(element);
  const unsubscribe = subscribeViewportGeometry(style.apply, scope);
  return {
    destroy() {
      unsubscribe();
      style.destroy();
    },
  };
}

export function setViewportGeometrySource(next: ViewportGeometrySource) {
  source = next;
  sourceListeners.forEach((listener) => listener());
}

export function installViewportLayout(
  shell: HTMLElement,
  readKeyboardMotionScope: () => KeyboardMotionScope = () => 'none',
) {
  const root = document.documentElement;
  const activeViewport = window.visualViewport;
  const virtualKeyboard = (
    navigator as Navigator & { virtualKeyboard?: { overlaysContent: boolean } }
  ).virtualKeyboard;
  const previousOverlaysContent = virtualKeyboard?.overlaysContent;
  const layout = viewportStyle(shell);
  if (source.type === 'browser') layout.apply(readViewportGeometry('shell'));
  const androidMotion = createAndroidChatKeyboardMotion(shell, height =>
    layout.apply({ type: 'visual', height, top: 0 }));
  const uninstallIosKeyboardMotion = installIosKeyboardMotion(shell, readKeyboardMotionScope,
    (listener) => subscribeViewportGeometry((geometry) => listener(geometry.height), 'shell'));
  let pendingFrame = 0;
  let confirmFrame = 0;
  const appliedViewports: Partial<Record<ViewportScope, ViewportGeometry>> = {};
  let appliedComposerSafeBottom: 'css' | 'zero' | undefined;

  function dispatchViewportChange() {
    window.dispatchEvent(new CustomEvent(APP_VISUAL_VIEWPORT_CHANGE_EVENT));
  }

  function isSameViewport(previous: ViewportGeometry | undefined, next: ViewportGeometry) {
    return (
      previous?.type === next.type &&
      previous.height === next.height &&
      previous.top === next.top
    );
  }

  function applyViewport(next: ViewportGeometry) {
    // 动画末帧和静止帧的可见高度可以完全相同。必须先处理阶段交接，再去重订阅通知。
    // 只有真实根壳暂缓缩短，审批卡、菜单等仍读取本帧可用高度。
    const viewports = { visible: next, shell: readViewportGeometry('shell'), sidebar: readViewportGeometry('sidebar') };
    if (source.type === 'host' && source.layout.type === 'shell-motion' && readKeyboardMotionScope() === 'chat') {
      androidMotion.move(source.layout.viewportHeight, source.height, source.layout.timing);
    } else {
      layout.apply(viewports.shell);
      androidMotion.release();
    }
    // 原生整卡已经避让安全区；Android 根壳只扣新增键盘高度，仍保留导航安全区。
    const composerOwnsSafeBottom =
      source.type === 'host' || (source.type === 'browser' && next.type === 'layout');
    const safeBottom = composerOwnsSafeBottom ? 'css' : 'zero';
    if (appliedComposerSafeBottom !== safeBottom) {
      if (composerOwnsSafeBottom) root.style.removeProperty(COMPOSER_SAFE_BOTTOM);
      else root.style.setProperty(COMPOSER_SAFE_BOTTOM, '0px');
      appliedComposerSafeBottom = safeBottom;
    }
    let changed = false;
    for (const scope of viewportScopes) {
      const geometry = viewports[scope];
      if (isSameViewport(appliedViewports[scope], geometry)) continue;
      appliedViewports[scope] = geometry;
      geometryListeners[scope].forEach((listener) => listener(geometry));
      changed = true;
    }
    if (changed) dispatchViewportChange();
  }

  function syncViewportVars() {
    // Android 宿主已接管几何，浏览器的晚到事件不能覆盖同一帧。
    if (source.type === 'host') return;
    // 合并同一帧内的 resize/scroll，不取消已经排队的确认帧。
    // 旧几何在新几何确认前继续生效，避免键盘动画期间反复退回 100dvh。
    if (pendingFrame || confirmFrame) return;

    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      confirmFrame = requestAnimationFrame(() => {
        confirmFrame = 0;
        applyViewport(readViewportGeometry());
      });
    });
  }

  function applySource() {
    shell.toggleAttribute('data-host-ime', source.type === 'host');
    // 宿主负责 IME 高度时，禁止 Chromium 再平移聚焦输入框，否则副屏会重复上移。
    // https://www.w3.org/TR/virtual-keyboard/#dom-virtualkeyboard-overlayscontent
    if (virtualKeyboard) {
      const overlaysContent = source.type === 'host' ? true : previousOverlaysContent!;
      if (virtualKeyboard.overlaysContent !== overlaysContent)
        virtualKeyboard.overlaysContent = overlaysContent;
    }
    cancelAnimationFrame(pendingFrame);
    cancelAnimationFrame(confirmFrame);
    pendingFrame = 0;
    confirmFrame = 0;
    applyViewport(readViewportGeometry());
  }

  sourceListeners.add(applySource);
  if (source.type === 'host' || source.type === 'nativeFloating') applySource();
  else syncViewportVars();

  activeViewport?.addEventListener('resize', syncViewportVars);
  activeViewport?.addEventListener('scroll', syncViewportVars);
  window.addEventListener('resize', syncViewportVars);
  window.addEventListener('orientationchange', syncViewportVars);

  return () => {
    uninstallIosKeyboardMotion();
    androidMotion.release();
    shell.removeAttribute('data-host-ime');
    cancelAnimationFrame(pendingFrame);
    cancelAnimationFrame(confirmFrame);
    sourceListeners.delete(applySource);
    activeViewport?.removeEventListener('resize', syncViewportVars);
    activeViewport?.removeEventListener('scroll', syncViewportVars);
    window.removeEventListener('resize', syncViewportVars);
    window.removeEventListener('orientationchange', syncViewportVars);
    layout.destroy();
    if (virtualKeyboard && virtualKeyboard.overlaysContent !== previousOverlaysContent)
      virtualKeyboard.overlaysContent = previousOverlaysContent!;
    root.style.removeProperty(COMPOSER_SAFE_BOTTOM);
  };
}
