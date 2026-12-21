// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import { BridgeRpcError } from '$lib/appServer/runtime/rpc-error';
import * as m from '$lib/paraglide/messages.js';
import { appView } from '$lib/stores/appState.svelte';
import { deepseekModel, model, render, trigger, settled, loaded, openModelMenu, selectModel } from './modelSelectorTestHarness';

it('手机按钮只显示推理图标，名称和强度保留在无障碍标签中', async () => {
  render();
  await loaded();
  expect(trigger().querySelector('svg')).not.toBeNull();
  expect(trigger().textContent?.trim()).toBe('');
  expect(trigger().classList.contains('w-10')).toBe(true);
  expect(trigger().querySelector('svg')!.getAttribute('width')).toBe('22');
  expect(trigger().querySelector('svg')!.getAttribute('height')).toBe('22');
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_medium());
});

it('桌面按钮仍展示模型名称，推理强度保留独立入口', async () => {
  render({ wide: true });
  await loaded();
  expect(trigger().textContent?.trim()).toBe('GPT-5.2');
  const reasoning = [...document.querySelectorAll('button')].find((button) =>
    button.getAttribute('aria-label')?.startsWith(`${m.model_selector_reasoning()}：`),
  );
  expect(reasoning?.textContent).toContain(m.reasoning_effort_medium());
});

it.each([false, true])('模型菜单的设置入口打开模型页，返回进入前的会话（宽屏 %s）', async (wide) => {
  appView.openConversationLink('model-settings-origin');
  try {
    render({ wide });
    await loaded();
    openModelMenu();
    const gear = document.querySelector<HTMLButtonElement>(`button[aria-label="${m.chat_model_open_settings()}"]`)!;
    expect(gear).not.toBeNull();
    if (!wide) expect(gear.nextElementSibling?.getAttribute('aria-label')).toBe(m.common_close());
    flushSync(() => gear.click());
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    if (!wide) {
      expect(window.location.hash).toBe('#/chat/model-settings-origin');
      const slide = gear.closest('[role="group"]')!.parentElement!;
      flushSync(() => slide.dispatchEvent(new Event('outroend')));
    }
    expect(window.location.hash).toBe('#/settings/models');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/chat/model-settings-origin');
  } finally {
    appView.switchToChat();
  }
});

it('桌面跨供应商切换等待生效时，思考面板保留原模型的档位且不能误改', async () => {
  const { bridge } = render({
    wide: true,
    providerEnv: { DEEPSEEK_API_KEY: 'test-key' },
    catalogs: { openai: [model], deepseek: [deepseekModel] },
  });
  bridge.selectThreadModelConfiguration.mockImplementationOnce(async (selection) => ({
    ...selection, model: model.model, modelProvider: 'openai', reasoningEffort: 'medium',
    next: { type: 'pending', selection },
  }));
  await loaded();
  await selectModel(deepseekModel.displayName);
  const control = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${m.model_selector_reasoning()}：${m.reasoning_effort_medium()}"]`,
  )!;
  flushSync(() => control.click());
  expect(control.getAttribute('aria-expanded')).toBe('true');
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
  expect(slider.matches(':disabled')).toBe(true);
  expect(slider.max).toBe('2'); // 原模型三档，排队中的 DeepSeek 有四档。
  expect(slider.value).toBe('1');
});

it.each([
  { wide: true, container: 'app-popover-list' },
  { wide: false, container: 'app-sheet-list' },
])('模型选项和分组标题共用 $container 的布局', async ({ wide, container }) => {
  render({
    wide,
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: { openai: [model], deepseek: [deepseekModel] },
  });
  await loaded();
  flushSync(() => trigger().click());

  const list = document.querySelector(`.${container}`)!;
  const row = [...list.querySelectorAll('button.app-list-row')]
    .find((button) => button.textContent?.includes('GPT-5.2'));
  expect(row?.closest('fieldset')?.querySelector('.app-list-inset.text-text-tertiary')?.textContent)
    .toContain(m.settings_models_chatgpt());
  await vi.waitFor(() => {
    expect(list.textContent).toContain('DeepSeek Flash');
    const separators = list.querySelectorAll('fieldset > hr');
    expect(separators).toHaveLength(1);
    expect(separators[0]?.previousElementSibling?.matches(
      wide ? 'button.app-list-row' : '[data-selected-model-settings]',
    )).toBe(true);
    expect(separators[0]?.nextElementSibling?.matches('.app-list-inset.text-text-tertiary')).toBe(true);
  });
});

it('小屏加载时保持图标按钮的固定占位', async () => {
  render();
  await loaded();
  window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'loading' } }));
  flushSync();
  expect(trigger().getAttribute('aria-busy')).toBe('true');
  expect(trigger().classList.contains('w-10')).toBe(true);
  expect(trigger().textContent?.trim()).toBe('');
});

it('窄屏重新打开模型抽屉时还原上次位置，不按模型重新定位', async () => {
  // jsdom 的动画替身不会自行通知退场结束，在这里显式完成，验证的是真正重挂载。
  const stubAnimate = Element.prototype.animate;
  using animation = vi.spyOn(Element.prototype, 'animate').mockImplementation(
    function (this: Element, ...args) {
      const playback = stubAnimate.apply(this, args);
      let canceled = false;
      playback.cancel = () => { canceled = true; };
      queueMicrotask(() => {
        if (!canceled) playback.onfinish?.call(playback, new Event('finish') as AnimationPlaybackEvent);
      });
      return playback;
    },
  );
  render();
  await loaded();
  openModelMenu();
  const previous = document.querySelector<HTMLElement>('[data-bottom-sheet-scroll]')!;
  expect(previous.scrollTop).toBe(0);
  previous.scrollTop = 144;

  const close = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
    .find((button) => button.getAttribute('aria-label') === m.common_close())!;
  flushSync(() => close.click());
  await vi.waitFor(() => expect(previous.isConnected).toBe(false));
  openModelMenu();

  const reopened = document.querySelector<HTMLElement>('[data-bottom-sheet-scroll]');
  expect(reopened).not.toBe(previous);
  expect(reopened?.scrollTop).toBe(144);
  expect(document.documentElement.scrollTop).toBe(0);
});

function retryButton() {
  return [...document.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === m.model_selector_reload(),
  );
}

it('手机模型读取遇到未初始化时清除旧模型，明确重试并先握手再读取', async () => {
  const { bridge } = render();
  await loaded();
  const read = bridge.threadModelContext.getMockImplementation()!;
  const notReady = new BridgeRpcError({ code: -32600, message: 'Not initialized' });
  bridge.threadModelContext.mockRejectedValue(notReady);
  bridge.attachToAppServer.mockRejectedValueOnce(notReady);
  window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'initial' } }));
  await settled();
  expect(trigger().getAttribute('aria-label')).toBe(
    `${m.model_selector_title()}：${m.model_selector_service_not_ready()}`,
  );
  expect(trigger().querySelector('svg.lucide-circle-alert')?.getAttribute('width')).toBe('22');
  expect(trigger().textContent?.trim()).toBe('');
  const readCount = bridge.threadModelContext.mock.calls.length;
  trigger().click();

  const expectNotInitialized = () => {
    expect(document.body.textContent).toContain(m.model_selector_service_not_ready());
    expect(document.body.textContent).not.toContain('Not initialized');
    expect(retryButton()).toBeDefined();
  };
  await vi.waitFor(expectNotInitialized);
  expect(bridge.attachToAppServer).not.toHaveBeenCalled();
  retryButton()!.click();
  await settled();
  await vi.waitFor(expectNotInitialized);
  expect(bridge.attachToAppServer).toHaveBeenCalledOnce();
  expect(bridge.threadModelContext).toHaveBeenCalledTimes(readCount);

  bridge.threadModelContext.mockImplementation(read);
  retryButton()!.click();
  await settled();
  await vi.waitFor(() => {
    expect(retryButton()).toBeUndefined();
    expect(document.body.textContent).not.toContain(m.model_selector_service_not_ready());
    expect(document.body.textContent).toContain('GPT-5.2');
  });
  await loaded();
  expect(trigger().querySelector('svg')?.getAttribute('width')).toBe('22');
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_medium());
  expect(bridge.attachToAppServer.mock.invocationCallOrder.at(-1)!).toBeLessThan(
    bridge.threadModelContext.mock.invocationCallOrder.at(-1)!,
  );
});

it('Mock 恢复连接后无需打开模型菜单也能恢复输入栏的模型图标', async () => {
  const { bridge } = render();
  await loaded();
  const read = bridge.threadModelContext.getMockImplementation()!;
  bridge.threadModelContext.mockRejectedValue(
    new BridgeRpcError({ code: -32600, message: 'Not initialized' }),
  );
  window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'initial' } }));
  await settled();
  expect(trigger().querySelector('svg.lucide-circle-alert')).not.toBeNull();
  expect(trigger().getAttribute('aria-expanded')).toBe('false');

  bridge.threadModelContext.mockImplementation(read);
  window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'reconnect' } }));
  await loaded();
  expect(bridge.attachToAppServer).toHaveBeenCalledOnce();
  expect(trigger().querySelector('svg')?.getAttribute('width')).toBe('22');
  expect(trigger().querySelector('svg.lucide-circle-alert')).toBeNull();
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
});

it('同一会话的流式内容和运行状态更新不重新读取模型或切换加载骨架', async () => {
  const { bridge, session } = render();
  await loaded();
  const icon = trigger().querySelector('svg');
  for (let index = 0; index < 5; index++) {
    session.set('current', {
      threadId: 'thread-a',
      streamedText: `流式片段 ${index}`,
      running: index < 4,
    });
    flushSync();
    expect(trigger().getAttribute('aria-busy')).toBe('false');
    await settled();
  }
  expect(bridge.modelConfigurationRead).not.toHaveBeenCalled();
  expect(bridge.threadModelContext).toHaveBeenCalledOnce();
  expect(bridge.providerModelCatalog).toHaveBeenCalledOnce();
  expect(trigger().querySelector('svg')).toBe(icon);
});

it('真正切换会话时重新读取对应线程的推理强度', async () => {
  const { bridge, session } = render();
  await loaded();
  session.set('current', { threadId: 'thread-b', streamedText: '', running: false });
  await settled();
  await vi.waitFor(() => {
    flushSync();
    expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_high());
  });
  expect(bridge.threadModelContext.mock.calls).toEqual([['thread-a'], ['thread-b']]);
});
