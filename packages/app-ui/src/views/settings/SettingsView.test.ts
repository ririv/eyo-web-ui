// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, get, writable } from 'svelte/store';
import SettingsView from './SettingsView.svelte';
import { appView } from '$lib/stores/appState.svelte';
import { settings } from '$lib/stores/settings.svelte';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import { APP_HEADER_ROW_CLASS, APP_HEADER_SAFE_AREA_CLASS } from '$lib/styles/appControls';
import { COMPOSER_PET_STORAGE_KEY, composerPetRuntime } from '$lib/viewport/composerPet';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { MockPhoneControl } from '$lib/bridge/mock/platform/phoneControl';
import { PHONE_CONTROL_HISTORY_METHOD } from '$lib/android/phoneControlHistory';
import { SYSTEM_PERMISSION_IDS } from '$lib/android/systemPermissions';

// 布局回归只验证路由容器，不在这里重复测试模型账号与远端目录加载。
vi.mock('./pages/ModelsPage.svelte', async () => ({
  default: (await import('./pages/GeneralPage.svelte')).default,
}));

beforeEach(() => {
  vi.spyOn(settings, 'ensureLoaded').mockResolvedValue(undefined);
  appView.selectSettingsPage('general');
  appView.navigationAnimation = 'browser';
  appPlatform.set('android');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  appView.navigationAnimation = 'app';
});

describe('设置布局由窗口容器传入', () => {
  it('关于页通过宿主打开外链，第三方许可从致谢进入并可返回', async () => {
    appView.selectSettingsPage(null);
    const host = document.body.appendChild(document.createElement('div'));
    const openExternalUrl = vi.fn().mockResolvedValue(undefined);
    const view = mount(SettingsView, {
      target: host,
      props: { layout: 'stacked' },
      context: new Map([[BRIDGE_CONTEXT_KEY, { openExternalUrl }]]),
    });
    const click = (label: string) => {
      const button = [...host.querySelectorAll('button')].find(item => item.textContent?.includes(label));
      expect(button).toBeDefined();
      flushSync(() => button!.click());
    };
    try {
      flushSync();
      click(m.settings_tabs_about());
      expect(appView.settingsPage).toBe('about');
      click(m.about_project());
      click(m.about_author());
      click('OpenAI Codex');
      expect(openExternalUrl.mock.calls).toEqual([
        ['https://github.com/ririv/Eyo'],
        ['https://x.com/ririvnow'],
        ['https://github.com/openai/codex'],
      ]);
      const notice = 'Copyright <author>\n\nLicense text';
      const read = vi.fn().mockResolvedValue(new Response(notice));
      vi.stubGlobal('fetch', read);
      click(m.about_other_software());
      expect(appView.parentRoute).toEqual({ type: 'settings', page: 'about' });
      expect(read).toHaveBeenCalledExactlyOnceWith('./THIRD_PARTY_NOTICES.txt');
      await vi.waitFor(() => expect(host.querySelector('pre')?.textContent).toBe(notice));
      expect(openExternalUrl).toHaveBeenCalledTimes(3);
      flushSync(() => appView.navigateUp());
      expect(appView.settingsPage).toBe('about');
      expect(host.textContent).toContain(m.about_other_software());
    } finally {
      await unmount(view);
      host.remove();
    }
  });

  it('Android 的手机操控和操作记录归入独立入口，系统权限不读取手机操控状态', async () => {
    const phone = new MockPhoneControl();
    const rpc = vi.fn(async (method: string) => {
      if (method === 'i-platform/systemPermissions/status') return { permissions: SYSTEM_PERMISSION_IDS.map((id) => ({ id, state: 'granted' })) };
      if (method === PHONE_CONTROL_HISTORY_METHOD) return { enabled: true, entries: [], nextCursor: null };
      if (method === 'i-platform/phoneControl/status') return phone.handle('status', {});
      throw new Error(`未预期的请求：${method}`);
    });
    appView.selectSettingsPage('system-permissions');
    const target = document.body.appendChild(document.createElement('div'));
    const view = mount(SettingsView, {
      target, props: { layout: 'split' },
      context: new Map([[BRIDGE_CONTEXT_KEY, { rpc, subscribe: () => () => {}, getSessionSnapshot: () => ({}) }]]),
    });
    const button = (text: string) => [...target.querySelectorAll<HTMLButtonElement>('button')]
      .find((item) => item.textContent?.trim() === text);
    try {
      await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('i-platform/systemPermissions/status', undefined));
      expect(button(m.phone_control_history_title())).toBeUndefined();
      expect(rpc.mock.calls.some(([method]) => method.startsWith('i-platform/phoneControl/'))).toBe(false);
      const entry = button(m.settings_tabs_phone_use());
      expect(entry).toBeDefined();
      flushSync(() => entry?.click());
      expect(appView.settingsPage).toBe('device-use');
      await vi.waitFor(() => expect(button(m.phone_control_history_title())).toBeDefined());
      flushSync(() => button(m.phone_control_history_title())?.click());
      await vi.waitFor(() => expect(rpc.mock.calls.some(([method]) => method === PHONE_CONTROL_HISTORY_METHOD)).toBe(true));
      expect(appView.phoneControlHistoryOpen).toBe(true);
      expect(appView.parentRoute).toEqual({ type: 'settings', page: 'device-use' });
      flushSync(() => appPlatform.set('ios'));
      expect(button(m.settings_tabs_phone_use())).toBeUndefined();
      expect(appView.phoneControlHistoryOpen).toBe(false);
    } finally {
      await unmount(view);
      target.remove();
    }
  });

  it.each(['macos', 'windows', 'linux', 'ios'] as const)('%s 的入口和直达路由遵守宿主平台，不请求 Android 能力', async (os) => {
    appPlatform.set(os);
    appView.openPhoneControlHistory();
    const rpc = vi.fn();
    const target = document.body.appendChild(document.createElement('div'));
    const view = mount(SettingsView, {
      target, props: { layout: 'split' },
      context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    });
    try {
      flushSync();
      const list = target.querySelector('#settings-nav-scroll')?.textContent;
      expect(list).not.toContain(m.settings_tabs_phone_use());
      expect(list?.includes(m.settings_tabs_computer_use())).toBe(os !== 'ios');
      expect(appView.settingsPage).toBe(os === 'ios' ? 'models' : 'device-use');
      expect(appView.phoneControlHistoryOpen).toBe(false);
      expect(rpc).not.toHaveBeenCalled();
      expect(target.textContent?.includes(m.settings_computer_use_no_controls())).toBe(os !== 'ios');
    } finally {
      await unmount(view);
      target.remove();
    }
  });

  it('窄屏设置的列表和详情不重复绘制外壳背景', async () => {
    appView.selectSettingsPage(null);
    const host = document.body.appendChild(document.createElement('div'));
    const view = mount(SettingsView, {
      target: host,
      props: { layout: 'stacked' },
      context: new Map([[BRIDGE_CONTEXT_KEY, {} as BridgeClient]]),
    });
    try {
      flushSync();
      const list = host.querySelector('#settings-nav-scroll');
      expect(list).not.toBeNull();
      expect(list?.closest('.bg-bg-primary')).toBeNull();
      flushSync(() => appView.selectSettingsPage('appearance'));
      const detail = host.querySelector('[data-settings-detail-scroll]');
      expect(detail).not.toBeNull();
      expect(detail?.closest('.bg-bg-primary')).toBeNull();
      expect(host.querySelector('[data-navigation-page-material]')).toBeNull();
    } finally {
      await unmount(view);
      host.remove();
    }
  });

  it('设置首页的外观入口不显示当前主题，进入详情后仍可看到主题选项', async () => {
    appView.selectSettingsPage(null);
    const host = document.body.appendChild(document.createElement('div'));
    const view = mount(SettingsView, {
      target: host,
      props: { layout: 'stacked' },
      context: new Map([[BRIDGE_CONTEXT_KEY, {} as BridgeClient]]),
    });
    try {
      flushSync();
      const appearance = [...host.querySelectorAll<HTMLButtonElement>('#settings-nav-scroll button')]
        .find((button) => button.textContent?.includes(m.settings_tabs_appearance()));
      expect(appearance?.textContent?.trim()).toBe(m.settings_tabs_appearance());
      expect(appearance?.querySelector('.lucide-chevron-right')).not.toBeNull();
      flushSync(() => appearance?.click());
      expect(appView.settingsPage).toBe('appearance');
      expect([...host.querySelectorAll('#settings-theme [role="radio"]')]
        .map((option) => option.textContent?.trim())).toEqual([
          m.settings_theme_system(), m.settings_theme_light(), m.settings_theme_dark(),
        ]);
    } finally {
      await unmount(view);
      host.remove();
    }
  });

  it('网页桌宠实验独立显示伙伴菜单并保存开关', async () => {
    const previousUrl = location.href;
    expect(get(composerPetRuntime)).toBe(false);
    history.replaceState(history.state, '', '?composerPet=web');
    appView.selectSettingsPage(null);
    const host = document.createElement('div');
    document.body.append(host);
    const view = mount(SettingsView, {
      target: host,
      props: { layout: 'stacked' },
      context: new Map([[BRIDGE_CONTEXT_KEY, {} as BridgeClient]]),
    });
    const companionEntry = () => [...host.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === m.settings_tabs_companion());
    try {
      flushSync();
      expect(companionEntry()).toBeDefined();
      flushSync(() => companionEntry()?.click());
      expect(appView.settingsPage).toBe('companion');
      const toggle = host.querySelector<HTMLButtonElement>('[role="switch"]');
      expect(toggle?.getAttribute('aria-checked')).toBe('false');
      flushSync(() => toggle?.click());
      expect(toggle?.getAttribute('aria-checked')).toBe('true');
      expect(localStorage.getItem(COMPOSER_PET_STORAGE_KEY)).toBe('true');
    } finally {
      await unmount(view);
      history.replaceState(history.state, '', previousUrl);
      settings.setComposerPetEnabled(false);
      localStorage.removeItem(COMPOSER_PET_STORAGE_KEY);
      host.remove();
    }
  });

  it.each(['stacked', 'split'] as const)('%s 的列、标题和返回入口始终一致', async (layout) => {
    // 模拟宿主判定与子组件重新查询不一致：结构必须服从父级，不能各查一次。
    const matchMedia = vi.fn((query: string) => ({
      media: query,
      matches: layout !== 'split',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    const host = document.createElement('div');
    document.body.append(host);
    const view = mount(SettingsView, {
      target: host,
      props: { layout },
      context: new Map([[BRIDGE_CONTEXT_KEY, {} as BridgeClient]]),
    });
    try {
      flushSync();
      const headers = host.querySelectorAll('header');
      expect(headers).toHaveLength(layout === 'split' ? 2 : 1);
      // iPad 浮窗的两个标题都要与关闭按钮同高，只有全屏设置页避让状态栏。
      for (const header of headers) {
        expect(header.classList.contains(APP_HEADER_ROW_CLASS)).toBe(layout === 'split');
        expect(header.classList.contains(APP_HEADER_SAFE_AREA_CLASS)).toBe(layout === 'stacked');
      }
      expect(host.querySelectorAll(`button[title="${m.common_back()}"]`)).toHaveLength(
        layout === 'split' ? 0 : 1,
      );
      expect(host.querySelectorAll('header .text-center')).toHaveLength(layout === 'split' ? 0 : 1);
      const nav = host.querySelector('#settings-nav-scroll');
      expect(nav !== null).toBe(layout === 'split');
      if (nav) {
        expect(nav.parentElement?.parentElement?.classList.contains('w-72')).toBe(true);
        expect(nav.querySelector('.lucide-chevron-right')).toBeNull();
      }
      expect(matchMedia.mock.calls.every(([query]) => !query.includes('width'))).toBe(true);
    } finally {
      await unmount(view);
      host.remove();
    }
  });

  it('单栏的设置首页、详情和详情子页共用全宽标题栏和返回按钮位置', async () => {
    appView.selectSettingsPage(null);
    const host = document.createElement('div');
    document.body.append(host);
    const view = mount(SettingsView, {
      target: host,
      props: { layout: 'stacked' },
      context: new Map([[BRIDGE_CONTEXT_KEY, {} as BridgeClient]]),
    });
    function backLayout() {
      const button = host.querySelector<HTMLButtonElement>(`header button[title="${m.common_back()}"]`);
      const header = button?.closest('header');
      if (!button || !header) throw new Error('没有找到设置返回按钮');
      return {
        header: header.className,
        row: button.parentElement?.className,
        button: button.className,
      };
    }
    try {
      flushSync();
      const root = backLayout();
      flushSync(() => appView.selectSettingsPage('general'));
      expect(backLayout()).toEqual(root);
      flushSync(() => appView.openModelProvider('deepseek'));
      expect(backLayout()).toEqual(root);
    } finally {
      await unmount(view);
      host.remove();
    }
  });

  it('栈式根页保留导航箭头，桌面子页仍提供返回', async () => {
    appView.selectSettingsPage(null);
    const host = document.createElement('div');
    document.body.append(host);
    const layout = writable<'stacked' | 'split'>('stacked');
    const state = fromStore(layout);
    const view = mount(SettingsView, {
      target: host,
      props: {
        get layout() {
          return state.current;
        },
      },
      context: new Map([[BRIDGE_CONTEXT_KEY, {} as BridgeClient]]),
    });
    try {
      flushSync();
      expect(host.querySelectorAll('header')).toHaveLength(1);
      expect(host.querySelector('[data-settings-detail-scroll]')).toBeNull();
      expect(host.querySelector('#settings-nav-scroll .lucide-chevron-right')).not.toBeNull();
      // 切换布局与进入子页仍由路由状态驱动；不把桌面子页的返回一并删除。
      appView.openModelProvider('deepseek');
      layout.set('split');
      flushSync();
      expect(host.querySelectorAll('header')).toHaveLength(2);
      expect(host.querySelectorAll(`button[title="${m.common_back()}"]`)).toHaveLength(1);
      expect(host.querySelector('header .text-center')).toBeNull();
    } finally {
      await unmount(view);
      host.remove();
    }
  });
});
