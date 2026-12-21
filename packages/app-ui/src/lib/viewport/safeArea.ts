/** 视口四边被系统界面（刘海、状态栏、底部横条、导航栏）占用的距离，单位 css px。 */
export type SafeAreaInsets = { top: number; right: number; bottom: number; left: number };

/** 视口尺寸连同安全区，几何计算据此避开系统界面。 */
export type ViewportFrame = { width: number; height: number; safeArea: SafeAreaInsets };

export const NO_SAFE_AREA: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };

let probe: HTMLElement | null = null;

/**
 * 借助隐藏探针读取与 CSS 布局同源的安全区长度。
 * 底部使用当前视口仍需避让的量，避免视口已扣除遮挡时重复扣除。
 */
export function readSafeAreaInsets(): SafeAreaInsets {
  if (!probe || !probe.isConnected) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      padding:
        'var(--app-safe-area-top, 0px) var(--app-safe-area-right, 0px) var(--app-composer-safe-bottom, 0px) var(--app-safe-area-left, 0px)',
    });
    document.body.append(probe);
  }
  const style = getComputedStyle(probe);
  return {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
}

export function readViewportFrame(): ViewportFrame {
  return { width: window.innerWidth, height: window.innerHeight, safeArea: readSafeAreaInsets() };
}
