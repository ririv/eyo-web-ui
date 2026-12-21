import { isMock } from '$lib/bridge/mockMode';
import { mockWelcomeUrl, readMockWelcomeRoute, type MockWelcomeRoute } from './mockWelcomeRoute';

type StartupMode = 'idle' | 'loading' | 'failed' | 'disconnected';
type Preview = { mode: StartupMode } | { mode: 'welcome'; route: MockWelcomeRoute };

function readPreview(): Preview {
  const route = isMock
    ? readMockWelcomeRoute(window.location.search)
    : null;
  return route === null ? { mode: 'idle' } : { mode: 'welcome', route };
}

let preview = $state<Preview>(readPreview());

function show(next: Preview) {
  if (preview.mode === 'welcome' || next.mode === 'welcome') {
    const url = mockWelcomeUrl(window.location.href, next.mode === 'welcome' ? next.route : null);
    // 预览位置随刷新保留，不为展开或步骤切换新增浏览历史。
    window.history.replaceState(window.history.state, '', url);
  }
  preview = next;
}

export const mockStartupPreview = {
  get mode() { return preview.mode; },
  get welcomeRoute() { return preview.mode === 'welcome' ? preview.route : null; },
  setMode(mode: StartupMode) { show({ mode }); },
  openWelcome(route: MockWelcomeRoute) { show({ mode: 'welcome', route }); },
};
