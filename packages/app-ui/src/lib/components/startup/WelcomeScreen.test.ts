// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import WelcomeScreen from './WelcomeScreen.svelte';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import type { ModelConnectionSaveResult } from '$lib/appServer/api/config';
import { MockPhoneControl } from '$lib/bridge/mock/platform/phoneControl';
import type { WelcomeStep } from '$lib/startup/welcome';
import { settings } from '$lib/stores/settings.svelte';

beforeEach(() => {
  // DOM 测试不模拟实际滚动尺寸；占位和宽度在 Android WebView 上验证。
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
});

afterEach(() => vi.unstubAllGlobals());

it.each([true, false])('模型连接默认收起，供应商详情返回后保持展开，也可跳过配置（支持手机操控：%s）', async (supportsPhoneStep) => {
  const host = document.body.appendChild(document.createElement('div'));
  const step = fromStore(writable<WelcomeStep>('model'));
  const methodsExpanded = fromStore(writable(false));
  const selectedProvider = writable<string | null>(null);
  const provider = fromStore(selectedProvider);
  const matchMedia = window.matchMedia.bind(window);
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: query === '(prefers-reduced-motion: reduce)' }),
  );
  const onModelDone = vi.fn();
  const onFinish = vi.fn();
  const phone = new MockPhoneControl(() => true);
  const bridge = {
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    getSessionSnapshot: () => null,
    subscribe: () => () => {},
    openAiCredentialStatus: async () => ({ type: 'required' }),
    rpc: async (method: string) => phone.handle(method.slice('i-platform/phoneControl/'.length)),
  };
  const screen = mount(WelcomeScreen, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      get step() { return step.current; }, supportsPhoneStep, get providerId() { return provider.current; },
      onChooseProvider: selectedProvider.set, onModelDone,
      get phoneMethodsExpanded() { return methodsExpanded.current; },
      onPhoneMethodsExpandedChange: (expanded) => { methodsExpanded.current = expanded; },
      onBack: () => selectedProvider.set(null), onFinish,
    },
  });
  try {
    const title = host.querySelector('h1')!;
    const scrollArea = title.closest('.welcome-screen');
    const scrollbar = host.querySelector('[role="scrollbar"]');
    expect(scrollArea?.classList.contains('overlay-scrollbar-target')).toBe(true);
    expect(scrollbar?.getAttribute('aria-controls')).toBe(scrollArea?.id);
    const button = (label: string) => [...host.querySelectorAll('button')]
      .find((entry) => entry.textContent?.trim() === label);
    await vi.waitFor(() => {
      flushSync();
      expect(document.activeElement).toBe(title);
      expect(button(m.settings_models_connections())?.getAttribute('aria-expanded')).toBe('false');
      expect(host.querySelector('[aria-busy="false"]')).not.toBeNull();
    });
    const progress = host.querySelector('[role="progressbar"]');
    if (supportsPhoneStep) {
      expect(progress?.getAttribute('aria-valuenow')).toBe('1');
      expect(progress?.getAttribute('aria-valuemax')).toBe('2');
    } else {
      expect(progress).toBeNull();
    }
    expect(button(m.welcome_configure_model())).toBeUndefined();
    expect(button('DeepSeek API')).toBeUndefined();
    const disclosure = button(m.settings_models_connections())!;
    const brand = host.querySelector('.welcome-brand');
    expect(brand?.textContent?.trim()).toBe(m.welcome_title());
    expect(brand?.parentElement?.hasAttribute('aria-hidden')).toBe(false);
    const indicator = host.querySelector('.welcome-step-indicator');
    expect(indicator?.classList.contains('docked')).toBe(false);
    expect(indicator?.classList.contains('compact')).toBe(supportsPhoneStep);
    disclosure.click();
    flushSync();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('.welcome-step-indicator')).toBe(indicator);
    expect(indicator?.classList.contains('docked')).toBe(true);
    expect(indicator?.classList.contains('compact')).toBe(false);
    expect(host.querySelector('.welcome-brand')).toBe(brand);
    expect(brand?.classList.contains('docked')).toBe(false);
    expect(brand?.parentElement?.getAttribute('aria-hidden')).toBe('true');
    button('DeepSeek API')!.click();
    flushSync();
    expect(document.activeElement?.textContent?.trim()).toBe('DeepSeek API');
    expect(host.querySelector('.welcome-brand')).toBeNull();
    expect(host.querySelector('.welcome-step-indicator')?.classList.contains('docked')).toBe(false);
    expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe(supportsPhoneStep ? '1' : undefined);
    expect(host.querySelector('#settings-api-key')).not.toBeNull();
    button(m.common_back())!.click();
    flushSync();
    expect(document.activeElement?.textContent?.trim()).toBe(m.welcome_configure_model());
    const returnedDisclosure = button(m.settings_models_connections())!;
    expect(returnedDisclosure.getAttribute('aria-expanded')).toBe('true');
    returnedDisclosure.click();
    flushSync();
    expect(returnedDisclosure.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('.welcome-step-indicator')?.classList.contains('docked')).toBe(false);
    expect(host.querySelector('.welcome-brand')?.textContent?.trim()).toBe(m.welcome_title());
    expect(host.querySelector('.welcome-brand-slot')?.hasAttribute('aria-hidden')).toBe(false);
    if (supportsPhoneStep) {
      returnedDisclosure.click();
      flushSync();
      expect(returnedDisclosure.getAttribute('aria-expanded')).toBe('true');
    }
    button(m.welcome_later())!.click();
    expect(onModelDone).toHaveBeenCalledOnce();
    expect(onFinish).not.toHaveBeenCalled();
    if (supportsPhoneStep) {
      const bar = host.querySelector('[role="progressbar"]')!;
      const docked = bar.closest('.welcome-step-indicator');
      const highlight = bar.querySelector('.welcome-step-highlight');
      const label = document.getElementById(bar.getAttribute('aria-labelledby')!);
      step.current = 'phone';
      flushSync();
      expect(host.querySelector('[role="progressbar"]')).toBe(bar);
      expect(bar.querySelector('.welcome-step-highlight')).toBe(highlight);
      expect(docked?.classList.contains('docked')).toBe(true);
      expect(bar.getAttribute('aria-valuenow')).toBe('2');
      expect(label?.querySelector('.sr-only')?.textContent).toBe(m.welcome_step_phone());
      expect(document.activeElement?.textContent?.trim()).toBe(m.welcome_phone_offer_title());
      const phoneDisclosure = button(m.welcome_phone_offer_action())!;
      expect(phoneDisclosure.getAttribute('aria-expanded')).toBe('false');
      phoneDisclosure.click();
      flushSync();
      expect(docked?.classList.contains('docked')).toBe(true);
      phoneDisclosure.click();
      flushSync();
      expect(docked?.classList.contains('docked')).toBe(false);

      step.current = 'model';
      flushSync();
      const restoredList = button(m.settings_models_connections())!;
      expect(restoredList.getAttribute('aria-expanded')).toBe('true');
      expect(docked?.classList.contains('docked')).toBe(true);
      expect(host.querySelector('.welcome-brand-slot')?.getAttribute('aria-hidden')).toBe('true');
      restoredList.click();
      flushSync();
      expect(restoredList.getAttribute('aria-expanded')).toBe('false');
      expect(docked?.classList.contains('docked')).toBe(false);
      expect(host.querySelector('.welcome-brand-slot')?.hasAttribute('aria-hidden')).toBe(false);

      const restoredBrand = host.querySelector('.welcome-brand-slot');
      button(m.welcome_later())!.click();
      step.current = 'phone';
      flushSync();
      expect(docked?.classList.contains('docked')).toBe(false);
      expect(docked?.classList.contains('compact')).toBe(true);
      expect(host.querySelector('.welcome-brand-slot')).toBe(restoredBrand);
      expect(restoredBrand?.classList.contains('concealed')).toBe(true);
      expect(restoredBrand?.getAttribute('aria-hidden')).toBe('true');
      step.current = 'model';
      flushSync();
      expect(button(m.settings_models_connections())?.getAttribute('aria-expanded')).toBe('false');
      expect(docked?.classList.contains('docked')).toBe(false);
      expect(host.querySelector('.welcome-brand-slot')).toBe(restoredBrand);
      expect(restoredBrand?.classList.contains('concealed')).toBe(false);
      expect(restoredBrand?.hasAttribute('aria-hidden')).toBe(false);
    }
  } finally {
    await unmount(screen);
    media.mockRestore();
    host.remove();
  }
});

it('供应商详情直接下一步：等待失焦保存，失败留在详情，成功才进入手机操控', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const step = fromStore(writable<WelcomeStep>('model'));
  const provider = fromStore(writable<string | null>('deepseek'));
  const onModelDone = vi.fn(() => {
    provider.current = null;
    step.current = 'phone';
  });
  let completeSave: ((result: ModelConnectionSaveResult) => void) | undefined;
  const saveModelConnection = vi.fn(() => new Promise<ModelConnectionSaveResult>((resolve) => {
    completeSave = resolve;
  }));
  const bridge = {
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    getSessionSnapshot: () => null,
    subscribe: () => () => {},
    openAiCredentialStatus: async () => ({ type: 'required' }),
    saveModelConnection,
    rpc: async (method: string) => new MockPhoneControl(() => true).handle(method.slice('i-platform/phoneControl/'.length)),
  };
  await settings.load(bridge as unknown as BridgeClient);
  const screen = mount(WelcomeScreen, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      get step() { return step.current; },
      supportsPhoneStep: true,
      get providerId() { return provider.current; },
      onChooseProvider: vi.fn(), onModelDone,
      phoneMethodsExpanded: false, onPhoneMethodsExpandedChange: vi.fn(), onBack: vi.fn(), onFinish: vi.fn(),
    },
  });
  try {
    flushSync();
    const key = host.querySelector<HTMLInputElement>('#settings-api-key')!;
    const next = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === m.welcome_model_next())!;
    flushSync(() => settings.setPendingModelDraft(true));
    expect(next.disabled).toBe(true);
    flushSync(() => settings.setPendingModelDraft(false));
    expect(next.disabled).toBe(false);
    next.click();
    flushSync();
    expect(saveModelConnection).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.settings_models_key_required());
    await vi.waitFor(() => {
      flushSync();
      expect(next.disabled).toBe(false);
    });

    key.value = 'mock-key';
    key.dispatchEvent(new Event('input', { bubbles: true }));
    key.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    next.click();
    flushSync();
    expect(saveModelConnection).toHaveBeenCalledOnce();
    expect(onModelDone).not.toHaveBeenCalled();
    completeSave!({ type: 'environmentFailed' });
    await vi.waitFor(() => {
      flushSync();
      expect(next.disabled).toBe(false);
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.settings_models_environment_save_failed());
    });
    expect(onModelDone).not.toHaveBeenCalled();

    next.click();
    expect(saveModelConnection).toHaveBeenCalledTimes(2);
    completeSave!({ type: 'saved', env: { DEEPSEEK_API_KEY: 'mock-key' } });
    await vi.waitFor(() => {
      flushSync();
      expect(onModelDone).toHaveBeenCalledOnce();
      expect(document.activeElement?.textContent?.trim()).toBe(m.welcome_phone_offer_title());
    });
  } finally {
    await unmount(screen);
    host.remove();
  }
});

it('手机操控在当前页展开，且只有选择方式时才开启 App 内授权', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const onFinish = vi.fn();
  const methodsExpanded = fromStore(writable(false));
  const mock = new MockPhoneControl(() => true);
  mock.handle('authorize', { authorized: false });
  const rpc = vi.fn(async (method: string, params?: Record<string, unknown>) =>
    mock.handle(method.slice('i-platform/phoneControl/'.length), params),
  );
  const screen = mount(WelcomeScreen, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: {
      step: 'phone', supportsPhoneStep: true, providerId: null, onChooseProvider: vi.fn(),
      get phoneMethodsExpanded() { return methodsExpanded.current; },
      onPhoneMethodsExpandedChange: (expanded) => (methodsExpanded.current = expanded),
      onModelDone: vi.fn(), onBack: vi.fn(), onFinish,
    },
  });
  try {
    expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('2');
    const button = (label: string) => [...host.querySelectorAll('button')]
      .find((entry) => entry.textContent?.trim() === label);
    const heading = host.querySelector('h1');
    const disclosure = button(m.welcome_phone_offer_action())!;
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    button(m.welcome_phone_offer_skip())!.click();
    expect(onFinish).toHaveBeenCalledOnce();
    disclosure.click();
    const method = () => host.querySelector<HTMLButtonElement>(
      `[role="switch"][aria-label="${m.phone_control_service_accessibility()}"]`,
    );
    await vi.waitFor(() => {
      flushSync();
      expect(method()).not.toBeNull();
    });
    expect(host.querySelector('h1')).toBe(heading);
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('.welcome-step-indicator')?.classList.contains('docked')).toBe(true);
    expect(host.querySelector(`[role="switch"][aria-label="${m.phone_control_authorize_title()}"]`)).toBeNull();
    expect(rpc.mock.calls.every(([name]) => name === 'i-platform/phoneControl/status')).toBe(true);

    method()!.click();
    await vi.waitFor(() => {
      flushSync();
      expect(button(m.welcome_continue())).toBeDefined();
    });
    expect(rpc).toHaveBeenCalledWith('i-platform/phoneControl/accessibility/setEnabled', { enabled: true });
    expect(rpc).toHaveBeenCalledWith('i-platform/phoneControl/authorize', { authorized: true });
  } finally {
    await unmount(screen);
    host.remove();
  }
});
