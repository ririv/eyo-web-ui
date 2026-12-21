// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { BridgeRpcError } from '$lib/appServer/runtime/rpc-error';
import * as m from '$lib/paraglide/messages.js';
import { MockFloatingAssistant } from '$lib/bridge/mock/platform/floatingAssistant';
import { MockPhoneControl } from '$lib/bridge/mock/platform/phoneControl';
import { MockSystemPermissions } from '$lib/bridge/mock/platform/systemPermissions';
import PhoneControlSettings from './PhoneControlSettings.svelte';

// 设置行的展开块带收起动画，jsdom 的动画替身不推进时间；结构测试显式使用减少动态效果模式。
beforeEach(() => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.defineProperty(matchMedia(query), 'matches', {
      value: query === '(prefers-reduced-motion: reduce)',
    }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

vi.hoisted(() => {
  // 共享组件在模块加载时创建 MediaQuery，jsdom 没有 matchMedia。
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

function setup(
  scenarios: string[] = ['unavailable'],
  rejectSelect = false,
  accessibility = false,
  overlay = true,
) {
  const permissions = new MockSystemPermissions();
  if (accessibility) permissions.handle('grant', { id: 'accessibility' });
  if (overlay) permissions.handle('grant', { id: 'overlay' });
  const fake = new MockPhoneControl(() => permissions.granted('accessibility'));
  for (const scenario of scenarios) fake.setScenario(scenario);
  const floating = new MockFloatingAssistant(() => permissions.granted('overlay'));
  let pending = 0;
  let deviceInfoAvailable = true;
  const rpc = vi.fn(async (method: string, params?: Record<string, unknown>) => {
    pending++;
    try {
      await Promise.resolve();
      if (rejectSelect && method.endsWith('/select')) throw new Error('select rejected');
      if (!deviceInfoAvailable && method.endsWith('/adb/openDeviceInfo'))
        throw new BridgeRpcError({ code: -32004, message: 'missing device info settings' });
      if (method === 'i-platform/floatingAssistant') return floating.handle(params);
      // 真机点击后只打开设置，用户尚未允许时授权状态不变。
      if (method === 'i-platform/systemPermissions/grant' && params?.id === 'overlay')
        return permissions.handle('status');
      if (method.startsWith('i-platform/systemPermissions/'))
        return permissions.handle(method.replace('i-platform/systemPermissions/', ''), params);
      return fake.handle(method.replace('i-platform/phoneControl/', ''), params);
    } finally {
      pending--;
    }
  });
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(PhoneControlSettings, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
  });
  const toggle = (label: string = m.phone_control_authorize_title()) =>
    host.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`);
  const input = () => host.querySelector<HTMLInputElement>('#adb-pairing-code');
  async function ready() {
    await vi.waitFor(() => {
      flushSync();
      expect(pending).toBe(0);
      expect(toggle()).not.toBeNull();
    });
  }
  async function click(element: HTMLElement | undefined) {
    element!.click();
    await new Promise((resolve) => setTimeout(resolve));
    await ready();
  }
  // 移动端菜单以抽屉形式挂到 body 下，按钮从整个文档查找。
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  const alert = (label: string) =>
    [...host.querySelectorAll('[role="alert"]')].find((item) => item.textContent?.trim() === label);
  function fill(value: string) {
    input()!.value = value;
    input()!.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  }
  async function dispose() {
    await unmount(component);
    host.remove();
  }
  const adb = () => toggle(m.local_adb_title());
  const shizuku = () => toggle('Shizuku');
  return {
    rpc,
    setScenario: (scenario: string) => fake.setScenario(scenario),
    setDeviceInfoAvailable: (available: boolean) => (deviceInfoAvailable = available),
    grantOverlayInSettings: () => permissions.handle('grant', { id: 'overlay' }),
    host,
    toggle,
    adb,
    shizuku,
    input,
    ready,
    click,
    button,
    alert,
    fill,
    dispose,
  };
}

it('手机操控默认开启，关闭不影响通道；打开本机 ADB 展开配对，配对码失败保留、成功清空，关闭后停用', async () => {
  const app = setup();
  try {
    await app.ready();
    expect(app.toggle()!.getAttribute('aria-checked')).toBe('true');
    expect(app.host.textContent).toContain(m.phone_control_services_none());
    await app.click(app.toggle()!);
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/authorize', {
      authorized: false,
    });
    expect(app.toggle()!.getAttribute('aria-checked')).toBe('false');
    // 关闭后状态收起，行内只留固定说明。
    expect(app.host.textContent).not.toContain(m.phone_control_services_none());
    expect(app.input()).toBeNull();
    await app.click(app.adb()!);
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/select', { source: 'adb' });
    const steps = app.host.querySelectorAll('ol > li');
    expect(steps).toHaveLength(3);
    expect(steps[0].parentElement?.classList.contains('list-outside')).toBe(true);
    expect(steps[0].textContent?.trim()).toBe(m.local_adb_step_enable_for_pairing());
    expect(steps[1].querySelector('strong')?.textContent).toBe(m.local_adb_split_screen());
    expect(steps[1].textContent?.trim()).toBe(
      m.local_adb_split_screen() + m.local_adb_step_pair_after_split_screen(),
    );
    app.fill('12345');
    await app.click(app.button(m.local_adb_pair()));
    expect(app.host.textContent).toContain(m.local_adb_invalid_code());
    expect(app.rpc.mock.calls.some(([method]) => method.endsWith('/pair'))).toBe(false);
    app.fill('000000');
    await app.click(app.button(m.local_adb_pair()));
    expect(app.input()!.value).toBe('000000');
    app.fill('123456');
    await app.click(app.button(m.local_adb_pair()));
    expect(app.host.textContent).toContain(m.local_adb_connected({ port: 37002 }));
    expect(app.alert(m.local_adb_connected({ port: 37002 }))).toBeUndefined();
    // 连接后不再展示配对步骤。
    expect(app.input()).toBeNull();
    await app.click(app.adb()!);
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/select', { source: 'disabled' });
    expect(app.adb()!.getAttribute('aria-checked')).toBe('false');
  } finally {
    await app.dispose();
  }
});

it('未发现无线调试时先引导，刷新发现需配对后才显示表单', async () => {
  const app = setup(['adbWaitingForWireless']);
  try {
    await app.ready();
    expect(app.alert(m.local_adb_waiting_wireless())?.classList.contains('text-danger')).toBe(true);
    expect(app.input()).toBeNull();
    expect(app.button(m.local_adb_pair())).toBeUndefined();
    const steps = app.host.querySelectorAll('ol > li');
    expect(steps).toHaveLength(2);
    expect(steps[0].parentElement?.classList.contains('list-outside')).toBe(true);
    expect(steps[0].textContent).toContain(m.local_adb_enable_developer_options());
    expect(steps[1].textContent).toContain(m.local_adb_step_enable());
    await app.click(app.button(m.local_adb_open_device_info()));
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/adb/openDeviceInfo', undefined);
    await app.click(app.button(m.local_adb_open_settings()));
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/adb/openSettings', undefined);

    app.setScenario('adbPairingRequired');
    await vi.waitFor(() => {
      flushSync();
      expect(app.input()).not.toBeNull();
    }, { timeout: 2500 });
    expect(app.alert(m.local_adb_pairing_required())?.classList.contains('text-danger')).toBe(true);
    expect(app.button(m.local_adb_open_device_info())).toBeUndefined();
  } finally {
    await app.dispose();
  }
});

it('无法直达关于手机时就地给出手动路径，不自动打开其他页面', async () => {
  const app = setup(['adbWaitingForWireless']);
  try {
    app.setDeviceInfoAvailable(false);
    await app.ready();
    await app.click(app.button(m.local_adb_open_device_info()));
    expect(app.alert(m.local_adb_device_info_unavailable())).toBeDefined();
    expect(app.rpc).not.toHaveBeenCalledWith('i-platform/phoneControl/adb/openSettings', undefined);
    expect(app.button(m.local_adb_open_settings())?.disabled).toBe(false);
  } finally {
    await app.dispose();
  }
});

it('本机 ADB 与 Shizuku 互斥，打开一个另一个自动关闭；按检测到的身份授权', async () => {
  const app = setup(['shizukuShell']);
  try {
    await app.ready();
    await app.click(app.adb()!);
    await app.click(app.shizuku()!);
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/select', { source: 'shizuku' });
    expect(app.adb()!.getAttribute('aria-checked')).toBe('false');
    expect(app.input()).toBeNull();
    await app.click(app.button(m.android_backend_connect_shell()));
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/shizuku/connect', {
      consent: 'shell',
    });
    expect(app.button(m.android_backend_disconnect())).toBeDefined();
  } finally {
    await app.dispose();
  }
});

it('未检测到 Shizuku 时不列出；系统不支持 ADB 时禁用并说明；选择失败保留宿主状态', async () => {
  const none = setup(['unavailable', 'adbUnsupported']);
  try {
    await none.ready();
    expect(none.shizuku()).toBeNull();
    expect(none.adb()!.disabled).toBe(true);
    expect(none.host.textContent).toContain(m.local_adb_unsupported());
  } finally {
    await none.dispose();
  }
  const app = setup(['unavailable'], true);
  try {
    await app.ready();
    await app.click(app.adb()!);
    expect(app.host.textContent).toContain('select rejected');
    expect(app.adb()!.getAttribute('aria-checked')).toBe('false');
  } finally {
    await app.dispose();
  }
});

it('无障碍和 ADB 可以同时开启，关闭无障碍不影响 ADB 连接', async () => {
  const app = setup(['unavailable'], false, true);
  try {
    await app.ready();
    expect(app.host.textContent).toContain(m.phone_control_services_none());
    await app.click(app.toggle(m.phone_control_service_accessibility())!);
    expect(app.host.textContent).toContain(
      m.phone_control_services({ services: m.phone_control_service_accessibility() }),
    );
    await app.click(app.adb()!);
    app.fill('123456');
    await app.click(app.button(m.local_adb_pair()));
    expect(app.toggle(m.phone_control_service_accessibility())!.getAttribute('aria-checked')).toBe('true');
    expect(app.adb()!.getAttribute('aria-checked')).toBe('true');
    expect(app.host.textContent).toContain(m.local_adb_connected({ port: 37002 }));
    await app.click(app.toggle(m.phone_control_service_accessibility())!);
    expect(app.adb()!.getAttribute('aria-checked')).toBe('true');
    expect(app.host.textContent).toContain(
      m.phone_control_services({ services: m.local_adb_title() }),
    );
  } finally {
    await app.dispose();
  }
});

it('用户选择无障碍后，引导授权并使用同一个来源开关', async () => {
  const app = setup();
  try {
    await app.ready();
    await app.click(app.toggle(m.phone_control_service_accessibility())!);
    expect(app.rpc).toHaveBeenCalledWith('i-platform/phoneControl/accessibility/setEnabled', {
      enabled: true,
    });
    expect(app.alert(m.phone_control_accessibility_permission_required())?.classList.contains('text-danger')).toBe(true);
    await app.click(app.button(m.phone_control_accessibility_grant()));
    expect(app.rpc).toHaveBeenCalledWith('i-platform/systemPermissions/grant', {
      id: 'accessibility',
    });
    expect(app.host.textContent).toContain(
      m.phone_control_services({ services: m.phone_control_service_accessibility() }),
    );
  } finally {
    await app.dispose();
  }
});

it('宿主声明不支持时不展示无障碍来源', async () => {
  const app = setup(['accessibilityUnsupported']);
  try {
    await app.ready();
    expect(app.toggle(m.phone_control_service_accessibility())).toBeNull();
  } finally {
    await app.dispose();
  }
});

it('缺悬浮窗权限时可关闭助手；去系统设置授权后，助手开关恢复可用但不自动开启', async () => {
  const app = setup(['unavailable'], false, false, false);
  try {
    await app.ready();
    const floating = () => app.toggle(m.floating_assistant_title());
    await vi.waitFor(() => expect(floating()).not.toBeNull());
    expect(floating()!.getAttribute('aria-checked')).toBe('true');
    expect(app.alert(m.floating_assistant_permission())).toBeDefined();
    await app.click(floating()!);
    expect(app.rpc).toHaveBeenCalledWith('i-platform/floatingAssistant', { action: 'disable' });
    expect(floating()!.getAttribute('aria-checked')).toBe('false');
    expect(floating()!.disabled).toBe(true);
    const grant = () => app.button(m.system_permission_open_settings());
    await app.click(grant());
    expect(app.rpc.mock.calls.filter(([method]) => method === 'i-platform/systemPermissions/grant'))
      .toEqual([['i-platform/systemPermissions/grant', { id: 'overlay' }]]);
    expect(grant()).toBeDefined();
    expect(floating()!.disabled).toBe(true);
    app.grantOverlayInSettings();
    await vi.waitFor(() => {
      flushSync();
      expect(grant()).toBeUndefined();
      expect(app.alert(m.floating_assistant_permission())).toBeUndefined();
      expect(floating()!.disabled).toBe(false);
    }, { timeout: 2500 });
    expect(floating()!.getAttribute('aria-checked')).toBe('false');
    expect(app.rpc).not.toHaveBeenCalledWith('i-platform/floatingAssistant', { action: 'enable' });
    await app.click(floating()!);
    expect(floating()!.getAttribute('aria-checked')).toBe('true');
  } finally {
    await app.dispose();
  }
});
