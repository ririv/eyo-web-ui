import type { AgentViewportPanel, AgentViewportSurface } from './agentViewport.svelte';

export type AppMockView =
  | { type: 'application' }
  | {
      type: 'agentViewport';
      panel: AgentViewportPanel;
    };

export const agentViewportMockSurface: Extract<AgentViewportSurface, { type: 'browser' }> = {
  type: 'browser',
  title: '副屏浏览器',
  url: 'https://example.com/workspace',
  canGoBack: true,
  canGoForward: false,
  loading: false,
};

/** 原生 Android 副屏的示意画面，不连接设备、不启动真实 App。 */
export const agentViewportAndroidMockSnapshot = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 840">
  <rect width="420" height="840" fill="#f7f7fa"/>
  <text x="24" y="36" font-family="sans-serif" font-size="14" fill="#444">Android display · Mock</text>
  <text x="24" y="112" font-family="sans-serif" font-size="32" fill="#202124">Android App</text>
  <rect x="16" y="148" width="388" height="64" rx="20" fill="#e5e7eb"/>
  <rect x="16" y="236" width="388" height="272" rx="24" fill="#fff"/>
  <g fill="#e5e7eb"><circle cx="52" cy="280" r="14"/><circle cx="52" cy="348" r="14"/>
    <circle cx="52" cy="416" r="14"/><circle cx="52" cy="484" r="14"/>
    <rect x="84" y="272" width="200" height="16" rx="8"/><rect x="84" y="340" width="168" height="16" rx="8"/>
    <rect x="84" y="408" width="220" height="16" rx="8"/><rect x="84" y="476" width="180" height="16" rx="8"/></g>
  <rect x="150" y="820" width="120" height="5" rx="3" fill="#202124"/>
</svg>`)}`;

/** 浏览器端没有原生副屏，用绘制的网页示意图代替宿主返回的副屏快照。 */
export const agentViewportMockSnapshot = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1600">
  <rect width="1200" height="1600" fill="#f4f4f5"/>
  <rect width="1200" height="96" fill="#ffffff"/>
  <rect x="64" y="34" width="140" height="28" rx="8" fill="#27272a"/>
  <rect x="760" y="38" width="80" height="20" rx="6" fill="#d4d4d8"/>
  <rect x="868" y="38" width="80" height="20" rx="6" fill="#d4d4d8"/>
  <rect x="976" y="30" width="160" height="36" rx="18" fill="#3f3f46"/>
  <rect x="64" y="176" width="720" height="56" rx="12" fill="#27272a"/>
  <rect x="64" y="252" width="560" height="56" rx="12" fill="#27272a"/>
  <rect x="64" y="340" width="640" height="20" rx="6" fill="#a1a1aa"/>
  <rect x="64" y="376" width="520" height="20" rx="6" fill="#a1a1aa"/>
  <rect x="64" y="436" width="200" height="56" rx="28" fill="#3f3f46"/>
  <rect x="64" y="560" width="1072" height="420" rx="28" fill="#e4e4e7"/>
  <circle cx="600" cy="770" r="72" fill="#d4d4d8"/>
  <rect x="64" y="1032" width="336" height="260" rx="24" fill="#ffffff"/>
  <rect x="432" y="1032" width="336" height="260" rx="24" fill="#ffffff"/>
  <rect x="800" y="1032" width="336" height="260" rx="24" fill="#ffffff"/>
  <rect x="96" y="1072" width="180" height="20" rx="6" fill="#52525b"/>
  <rect x="464" y="1072" width="180" height="20" rx="6" fill="#52525b"/>
  <rect x="832" y="1072" width="180" height="20" rx="6" fill="#52525b"/>
  <rect x="96" y="1116" width="260" height="14" rx="5" fill="#d4d4d8"/>
  <rect x="464" y="1116" width="260" height="14" rx="5" fill="#d4d4d8"/>
  <rect x="832" y="1116" width="260" height="14" rx="5" fill="#d4d4d8"/>
  <rect x="96" y="1144" width="220" height="14" rx="5" fill="#d4d4d8"/>
  <rect x="464" y="1144" width="220" height="14" rx="5" fill="#d4d4d8"/>
  <rect x="832" y="1144" width="220" height="14" rx="5" fill="#d4d4d8"/>
  <rect x="64" y="1344" width="1072" height="200" rx="24" fill="#e4e4e7"/>
</svg>`)}`;

/** Parse the development-only mock entry selected by the URL. */
export function parseAppMockView(search: string): AppMockView {
  const mock = new URLSearchParams(search).get('mock');
  switch (mock) {
    case null:
    case '':
    case 'true':
      return { type: 'application' };
    case 'agent-viewport':
      return { type: 'agentViewport', panel: 'currentTurn' };
    default:
      throw new Error(`不支持的 Mock 地址：mock=${mock}`);
  }
}

export function createAgentViewportMockNotification(
  threadId: string,
  panel: AgentViewportPanel,
  workspaceThreadIds: string[],
  surface: AgentViewportSurface = agentViewportMockSurface,
): Record<string, unknown> {
  return {
    threadId,
    mode: panel,
    surface,
    workspaceThreadIds,
  };
}

export function createAgentViewportFullMockNotification(
  workspaceThreadIds: string[],
): Record<string, unknown> {
  return { threadId: null, mode: 'full', workspaceThreadIds };
}

export function createAgentViewportWindowMockNotification(
  threadId: string,
  panel: AgentViewportPanel,
  workspaceThreadIds: string[],
  surface: AgentViewportSurface,
): Record<string, unknown> {
  return { threadId, mode: 'windowed', panel, surface, workspaceThreadIds };
}

export function createAgentViewportMinimizedMockNotification(
  threadId: string,
  workspaceThreadIds: string[],
  surface: AgentViewportSurface,
): Record<string, unknown> {
  return { threadId, mode: 'minimized', task: { title: surface.title, type: surface.type }, rearTaskType: null, workspaceThreadIds };
}
