import type { AppServerThreadItem } from '@ririv/codex-api';
import previewPhoto from '../assets/example-photo.jpg?inline';

type ToolCall = Extract<AppServerThreadItem, { type: 'clientToolCall' }>;
type ToolFixture = {
  tool?: string;
  arguments: ToolCall['arguments'];
  result: ToolCall['arguments'];
  image?: true;
  failed?: true;
};

export const MOCK_ANDROID_TOOL_CALL_PREFIX = 'mock-android-tool-';
export const MOCK_ANDROID_SCREENSHOT_ID = 'screenshot-tool-1';
export const MOCK_TOOL_EXAMPLES_ANCHOR = 'responses-bash-1';

const primaryGeometry = { geometryId: 'mock-primary', width: 420, height: 280, rotation: 0 };
const secondaryGeometry = { geometryId: 'mock-secondary', width: 420, height: 280 };
const sampleNodes = [{ role: 'button', text: 'Example', bounds: [80, 50, 240, 130] }];

// 这里只记录 AppAgentSession 当前 Android provider 的展示样例，不是可执行工具注册表。
export const androidMockToolGroups: Readonly<Record<string, Readonly<Record<string, ToolFixture>>>> = {
  in_app_browser: {
    webview: {
      arguments: { action: 'screenshot' },
      result: { width: 420, height: 280 },
      image: true,
    },
    dom: { arguments: { action: 'observe' }, result: { snapshot: '- heading "Example"' } },
    cdp: {
      arguments: { packet: { id: 1, method: 'Page.getLayoutMetrics' } },
      result: { id: 1, result: { cssContentSize: { x: 0, y: 0, width: 420, height: 280 } } },
    },
    touch: { arguments: { action: 'scroll', dx: 0, dy: 240 }, result: { ok: true } },
    owned_window: {
      arguments: { action: 'observe' },
      result: {
        ok: true,
        event: { payload: { data: {
          op: 'native_windows',
          nativeWindows: { status: 'available', windows: [{ text: ['Example dialog'] }] },
        } } },
      },
    },
  },
  wayland_display: {
    open: { arguments: { title: 'Mock Wayland' }, result: { status: 'ready' } },
    touch: { arguments: { action: 'tap', x: 0.5, y: 0.5 }, result: { ok: true } },
    windows: { arguments: {}, result: '当前图形窗口：[{"windowId":1,"title":"Example","focused":true}]' },
    focus: { arguments: { windowId: 1 }, result: { focused: true } },
    remote_open: {
      arguments: {
        host: 'example.invalid', user: 'demo', command: ['demo-app'],
        authentication: { type: 'privateKeyFile', path: '/mock/key' },
        hostKeyVerification: { type: 'knownHostsFile', path: '/mock/known_hosts' },
      },
      result: { status: 'ready', remote: true },
    },
  },
  phone_control: {
    status: {
      arguments: {},
      result: {
        authorized: true, privilegedSource: 'adb', services: ['accessibility', 'adb'],
        accessibilityEnabled: true, accessibility: { type: 'connected' },
        adb: { type: 'active', connection: { type: 'connected', port: 5555 } }, shizuku: { type: 'unavailable' },
        primaryScreen: { status: 'locked', source: 'accessibility', locked: true, power: 'on', uiTree: 'locked' },
        secondaryDisplay: { status: 'open', source: 'adb', uiTree: 'locked' },
        androidShell: { status: 'ready', source: 'adb' },
      },
    },
    select: { arguments: { source: 'disabled' }, result: { source: 'disabled' } },
    pair_adb: { arguments: { code: '000000' }, result: { paired: false }, failed: true },
  },
  android_screen: {
    screenshot: { arguments: {}, result: primaryGeometry, image: true },
    ui_tree: { arguments: {}, result: { ...primaryGeometry, nodes: sampleNodes, truncated: false } },
    touch: {
      arguments: { geometryId: primaryGeometry.geometryId, action: 'tap', x: 0.5, y: 0.5 },
      result: { ok: true },
    },
    key: {
      arguments: { geometryId: primaryGeometry.geometryId, keyCode: 4 },
      result: { ok: true },
    },
  },
  android_display: {
    open: { arguments: {}, result: { width: 420, height: 280 } },
    launch: {
      arguments: { component: 'com.example.mock/.MainActivity' },
      result: { ok: true },
    },
    screenshot: { arguments: {}, result: secondaryGeometry, image: true },
    ui_tree: { arguments: {}, result: { nodes: sampleNodes, truncated: false } },
    touch: { arguments: { action: 'tap', x: 0.5, y: 0.5 }, result: { ok: true } },
    key: { arguments: { keyCode: 4 }, result: { ok: true } },
  },
  // 不同 Android 发行版按能力登记 Godot 工具；Mock 覆盖含导出能力的完整版本。
  godot: {
    preview: { arguments: { path: '.' }, result: 'Godot 已在当前会话的 Android 副屏进入主循环。\n\n场景 Main 已加载。' },
    'export:apk': {
      tool: 'export',
      arguments: { format: 'apk', path: '.', output: 'demo.apk', package_id: 'com.example.mock', label: 'Demo' },
      result: { format: 'apk', output: '/mock/demo.apk' },
    },
    'export:web': {
      tool: 'export', arguments: { format: 'web', path: '.', output: 'demo-web.zip' },
      result: { format: 'web', output: '/mock/demo-web.zip' },
    },
    'export:pck': {
      tool: 'export', arguments: { format: 'pck', path: '.', output: 'demo.pck' },
      result: { format: 'pck', output: '/mock/demo.pck' },
    },
    'export:source': {
      tool: 'export', arguments: { format: 'source', path: '.', output: 'demo-source.zip' },
      result: { format: 'source', output: '/mock/demo-source.zip' },
    },
  },
};

const fixtures = new Map<string, { namespace: string; tool: string; fixture: ToolFixture }>(
  Object.entries(androidMockToolGroups).flatMap(([namespace, tools]) =>
    Object.entries(tools).map(([tool, fixture]) => [
      `${namespace}.${tool}`, { namespace, tool: fixture.tool ?? tool, fixture },
    ] as const),
  ),
);

export function createAndroidMockToolExamples(): ToolCall[] {
  return [...fixtures.keys()].map((key) => createAndroidMockToolCall(
    `${MOCK_ANDROID_TOOL_CALL_PREFIX}example-${key}`, key,
  ));
}

export function createAndroidMockToolCall(id: string, key: string): ToolCall {
  const entry = fixtures.get(key);
  if (!entry) throw new Error(`未知的 Android Mock 工具：${key}`);
  const { namespace, tool, fixture } = entry;
  return {
    type: 'clientToolCall',
    id,
    namespace,
    tool,
    arguments: fixture.arguments,
    status: fixture.failed ? 'failed' : 'completed',
    contentItems: [
      { type: 'inputText', text: typeof fixture.result === 'string' ? fixture.result : JSON.stringify(fixture.result) },
      ...(fixture.image ? [{ type: 'inputImage' as const, imageUrl: previewPhoto }] : []),
    ],
    success: !fixture.failed,
    durationMs: 120,
  };
}
