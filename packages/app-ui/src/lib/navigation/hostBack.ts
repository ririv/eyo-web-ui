/**
 * 宿主系统返回键的入口。
 *
 * 安卓的返回键不再让 WebView 沿浏览历史后退，而是调用这里，按页面层级逐级返回：
 * 先关掉最上层浮层，再回到上一级页面。返回 false 表示 Web 已在根页面，宿主应把
 * 这次返回交还给系统（通常是退出应用）。
 *
 * 宿主通过 evaluateJavascript 同步取到返回值，所以这里必须是同步函数。
 */
export type HostNavigation = {
  canGoBack(): boolean;
  back(): boolean;
};

export function createHostNavigation(
  hasOverlay: () => boolean,
  dismissTop: () => boolean,
  readPageBack: () => (() => void) | null,
): HostNavigation {
  return {
    canGoBack: () => hasOverlay() || readPageBack() !== null,
    back() {
      if (dismissTop()) return true;
      const goBack = readPageBack();
      if (goBack === null) return false;
      goBack();
      return true;
    },
  };
}

declare global {
  interface Window {
    WebUiNavigation?: HostNavigation;
  }
}

export function installHostNavigation(target: Window, navigation: HostNavigation): () => void {
  target.WebUiNavigation = navigation;
  return () => {
    if (target.WebUiNavigation === navigation) delete target.WebUiNavigation;
  };
}
