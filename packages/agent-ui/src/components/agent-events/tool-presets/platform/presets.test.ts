import { describe, expect, it } from 'vitest';
import { ExecStatus, type ClientToolCall } from '../../../../model/index.js';
import * as m from '../../../../paraglide/messages.js';
import { platformToolPreset } from './presets.js';
import { platformDetails } from './results.js';

function call(
  namespace: string,
  tool: string,
  args: Extract<ClientToolCall['presentation'], { type: 'generic' }>['arguments'] = {},
  output: string | null = null,
): ClientToolCall {
  return {
    id: 'call', namespace, tool, status: ExecStatus.Success, output,
    imageUrls: [], durationMs: null, presentation: { type: 'generic', arguments: args },
  };
}

describe('平台工具预设', () => {
  it.each([
    ['in_app_browser', ['webview', 'dom', 'cdp', 'touch', 'owned_window']],
    ['wayland_display', ['open', 'touch', 'windows', 'focus', 'remote_open']],
    ['phone_control', ['status', 'select', 'pair_adb']],
    ['android_screen', ['screenshot', 'ui_tree', 'touch', 'key']],
    ['android_display', ['open', 'launch', 'screenshot', 'ui_tree', 'touch', 'key']],
    ['godot', ['preview', 'export']],
  ] as const)('%s 的每个工具都有明确的标题和图标', (namespace, tools) => {
    for (const tool of tools) {
      const preset = platformToolPreset(call(namespace, tool));
      expect(preset?.title).toBeTruthy();
      expect(preset?.context).toBeTruthy();
      expect(preset?.icon).toEqual(expect.any(Function));
    }
  });

  it('同一个浏览器工具按实际动作选标题和图标', () => {
    const open = platformToolPreset(call('in_app_browser', 'webview', { action: 'navigate' }));
    const capture = platformToolPreset(call('in_app_browser', 'webview', { action: 'screenshot' }));
    expect(open?.title).toBe(m.msg_platform_browser_open());
    expect(capture?.title).toBe(m.msg_platform_tool_screenshot());
    expect(capture?.icon).not.toBe(open?.icon);
    expect(capture?.colorGroup).toBe('browser');
    expect(open?.colorGroup).toBe(capture?.colorGroup);
  });

  it.each([
    ['phone_control', 'status', 'device'],
    ['android_screen', 'screenshot', 'device'],
    ['wayland_display', 'open', 'display'],
    ['android_display', 'screenshot', 'display'],
    ['godot', 'preview', 'development'],
  ])('%s 的 %s 属于 %s 配色分组', (namespace, tool, group) => {
    expect(platformToolPreset(call(namespace, tool))?.colorGroup).toBe(group);
  });

  it('远程副屏只提取主机，不把认证和密钥配置带入展示', () => {
    const data = call('wayland_display', 'remote_open', {
      host: 'example.invalid', authentication: { password: 'not-shown' },
    }, '{"secret":"not-shown"}');
    const preset = platformToolPreset(data)!;
    expect(platformDetails(data, preset.details)).toEqual({ sections: [], rows: [
      { label: m.msg_platform_tool_host(), value: 'example.invalid' },
      { label: m.msg_platform_tool_status(), value: m.msg_agent_status_completed() },
    ] });
  });

  it('Godot 导出把项目路径、包名和导出位置分栏呈现', () => {
    const data = call('godot', 'export', {
      format: 'apk', path: '.', label: 'Demo', package_id: 'com.example.demo', output: 'demo.apk',
    }, '{"format":"apk","output":"/tmp/demo.apk"}');
    const preset = platformToolPreset(data)!;
    expect(platformDetails(data, preset.details).rows).toEqual([
      { label: m.msg_platform_tool_project(), value: '.' },
      { label: m.msg_platform_tool_app_name(), value: 'Demo' },
      { label: m.msg_platform_tool_package(), value: 'com.example.demo' },
      { label: m.msg_platform_tool_output_path(), value: '/tmp/demo.apk' },
    ]);
  });

  it.each([
    ['web', m.msg_platform_godot_export_web],
    ['pck', m.msg_platform_godot_export_pack],
    ['source', m.msg_platform_godot_export_source],
  ] as const)('同一个导出工具按 %s 显示产物名称', (format, label) => {
    const data = call('godot', 'export', { format, path: '.' }, JSON.stringify({ format, output: 'exports/game' }));
    const preset = platformToolPreset(data)!;
    expect(preset.title).toBe(label());
    expect(platformDetails(data, preset.details).rows).toEqual([
      { label: m.msg_platform_tool_project(), value: '.' },
      { label: m.msg_platform_tool_output_path(), value: 'exports/game' },
    ]);
  });

  it('主屏锁定、无障碍待授权时，副屏和 Shell 独立展示，不把开关当作服务连接', () => {
    const data = call('phone_control', 'status', {}, JSON.stringify({
      authorized: true, accessibilityEnabled: true, accessibility: { type: 'permissionRequired' },
      primaryScreen: { source: 'accessibility', status: 'permissionRequired', locked: true },
      secondaryDisplay: { source: 'adb', status: 'available', uiTree: 'notOpen' },
      androidShell: { source: 'adb', status: 'ready' },
      adb: { connection: { type: 'connected' } },
    }));
    const preset = platformToolPreset(data)!;
    expect(platformDetails(data, preset.details)).toEqual({ sections: [], rows: [
      { label: m.msg_phone_authorized(), value: m.msg_phone_granted() },
      { label: m.msg_platform_tool_primary_ready(), value: [m.msg_platform_tool_accessibility(), m.msg_phone_permission_required()].join(' · ') },
      { label: m.msg_platform_tool_secondary_ready(), value: 'ADB · ' + m.msg_phone_available() },
      { label: m.msg_phone_shell(), value: 'ADB · ' + m.msg_platform_tool_ready() },
      { label: m.msg_platform_tool_accessibility(), value: m.msg_phone_permission_required() },
    ] });
  });

  it('主屏锁定不阻断副屏，但会阻断读取副屏控件树', () => {
    const data = call('phone_control', 'status', {}, JSON.stringify({
      primaryScreen: { source: 'sui', status: 'locked', uiTree: 'disabled' },
      secondaryDisplay: { source: 'sui', status: 'open', uiTree: 'locked' },
    }));
    const rows = platformDetails(data, platformToolPreset(data)!.details).rows;
    expect(rows[0].value).toBe('Sui · ' + m.msg_phone_locked());
    expect(rows[1].value).toContain(m.msg_phone_open());
    expect(rows[1].value).toContain(m.msg_phone_locked());
  });

  it('浏览器原生窗口从完成事件提取可见文字，不显示显示器编号', () => {
    const data = call('in_app_browser', 'owned_window', { action: 'observe' }, JSON.stringify({
      ok: true,
      event: { payload: { data: { op: 'native_windows', nativeWindows: {
        status: 'available', windows: [{ text: ['选择文件', '图片'], displayId: 20 }],
      } } } },
    }));
    expect(platformDetails(data, platformToolPreset(data)!.details)).toEqual({
      rows: [{ label: m.msg_platform_tool_window_count(), value: 1 }],
      sections: [{
        type: 'list', label: m.msg_platform_tool_window_list(),
        entries: [{ text: '选择文件 · 图片' }], truncated: false,
      }],
    });
  });
});
