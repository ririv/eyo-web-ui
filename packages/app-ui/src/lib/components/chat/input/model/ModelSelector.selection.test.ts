// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { ProviderCatalogModel } from '$lib/settings/providerCatalog';
import type { OpenAiCredentialStatus } from '$lib/settings/chatAccess';
import { invalidateOpenAiCredentials } from '$lib/settings/openAiCredentials.svelte';
import * as developmentFeatures from '$lib/developmentFeatures';
import * as m from '$lib/paraglide/messages.js';
import {
  deepseekModel,
  model,
  render,
  trigger,
  settled,
  loaded,
  openModelMenu,
  selectModel,
} from './modelSelectorTestHarness';

function renderProviderSwitch() {
  return render({
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key', DEEPSEEK_WIRE_API: 'responses' },
    catalogs: { openai: [model], deepseek: [deepseekModel] },
  });
}

it('新会话未连接 ChatGPT 时不读宿主目录，也不展示默认或预置模型', async () => {
  const { bridge } = render({
    active: false,
    credentials: { type: 'required' },
    catalogs: { openai: [model], deepseek: [deepseekModel] },
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
  });
  await loaded(m.model_selector_title());
  openModelMenu();
  await vi.waitFor(() => expect(document.body.textContent).toContain(deepseekModel.displayName));
  expect(trigger().getAttribute('aria-label')).not.toContain(model.displayName);
  expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain('ChatGPT');
  expect(document.body.textContent).not.toContain(model.displayName);
  expect(bridge.providerModelCatalog).not.toHaveBeenCalledWith('openai', expect.anything());
});

it.each([
  { type: 'chatgpt', email: 'mock@example.com', planType: 'plus' },
  { type: 'apiKey' },
] satisfies OpenAiCredentialStatus[])('凭据确认前隐藏目录，确认 $type 后加载，退出后不再请求', async (connected) => {
  const credentials = Promise.withResolvers<OpenAiCredentialStatus>();
  const { bridge } = render({ credentials: credentials.promise });
  await loaded(m.model_selector_title());
  openModelMenu();
  expect(document.body.textContent).not.toContain(model.displayName);
  expect(bridge.providerModelCatalog).not.toHaveBeenCalled();

  credentials.resolve(connected);
  await loaded(model.displayName);
  expect(document.body.textContent).toContain(model.displayName);
  expect(bridge.providerModelCatalog).toHaveBeenCalledExactlyOnceWith('openai', { type: 'host' });

  bridge.openAiCredentialStatus.mockResolvedValueOnce({ type: 'required' });
  invalidateOpenAiCredentials(bridge);
  await vi.waitFor(() => {
    flushSync();
    expect(document.body.textContent).not.toContain(model.displayName);
  });
  expect(bridge.providerModelCatalog).toHaveBeenCalledOnce();
});

it('跨供应商点击后立即提示切换，等待宿主确认才更换当前模型', async () => {
  const { bridge } = renderProviderSwitch();
  let confirm!: () => void;
  bridge.selectThreadModelConfiguration.mockImplementationOnce((params) =>
    new Promise((resolve) => { confirm = () => resolve(params); }),
  );
  await loaded();
  await selectModel(deepseekModel.displayName);

  expect(trigger().getAttribute('aria-busy')).toBe('true');
  expect(trigger().getAttribute('aria-label')).toContain(model.displayName);
  expect(trigger().getAttribute('aria-label')).toContain(m.model_selector_switching());
  const loader = document.querySelector('button.app-list-row [role="status"] .lucide-loader');
  const target = loader?.closest('button');
  expect(target?.textContent).toContain(deepseekModel.displayName);
  expect(loader?.closest('[role="status"]')?.textContent?.trim()).toBe(m.model_selector_switching());
  expect(document.querySelector('p[role="status"]')).toBeNull();
  expect(document.querySelector('.app-list-row .lucide-check')?.closest('button')?.textContent)
    .toContain(model.displayName);
  expect(trigger().getAttribute('aria-label')).not.toContain(deepseekModel.displayName);

  confirm();
  await loaded(deepseekModel.displayName);
  expect(target?.querySelector('.lucide-check')).not.toBeNull();
  expect(document.body.textContent).not.toContain(m.model_selector_switching());
});

it('运行中排队切换明示要等待，直到宿主通知时仍勾选原模型', async () => {
  const { bridge } = renderProviderSwitch();
  bridge.selectThreadModelConfiguration.mockImplementationOnce(async (selection) => ({
    ...selection,
    model: model.model,
    modelProvider: 'openai',
    next: { type: 'pending', selection },
  }));
  await loaded();
  await selectModel(deepseekModel.displayName);

  expect(trigger().getAttribute('aria-busy')).toBe('false');
  expect(trigger().getAttribute('aria-label')).toContain(model.displayName);
  expect(trigger().getAttribute('aria-label')).toContain(m.model_selector_waiting_to_switch());
  const waiting = document.querySelector('button.app-list-row [role="status"] .lucide-clock');
  expect(waiting?.closest('button')?.textContent).toContain(deepseekModel.displayName);
  expect(document.querySelector('p[role="status"]')).toBeNull();
  const checked = [...document.querySelectorAll('fieldset button')].find((node) =>
    node.querySelector('svg.lucide-check'),
  );
  expect(checked?.textContent).toContain(model.displayName);
});

it('跨供应商切换失败移除等待状态，不替换模型', async () => {
  const { bridge } = renderProviderSwitch();
  const request = Promise.withResolvers<never>();
  bridge.selectThreadModelConfiguration.mockReturnValueOnce(request.promise);
  await loaded();
  await selectModel(deepseekModel.displayName);
  expect(trigger().getAttribute('aria-busy')).toBe('true');
  request.reject(new Error('会话重载失败'));
  await loaded();
  await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toContain('会话重载失败'));
  expect(trigger().getAttribute('aria-label')).not.toContain(m.model_selector_switching());
  expect(document.querySelector('button.app-list-row [role="status"]')).toBeNull();
});

it('DeepSeek Messages 使用同一模型目录，并向会话提交所选强度', async () => {
  using feature = vi.spyOn(developmentFeatures, 'isFeatureEnabled');
  feature.mockImplementation((name) => name === developmentFeatures.BuildFeature.AnthropicMessages);
  const { bridge } = render({ providerId: 'deepseek', wireApi: 'messages', model: deepseekModel });
  await loaded(deepseekModel.displayName);
  expect(bridge.providerModelCatalog).toHaveBeenCalledWith(
    'deepseek',
    expect.objectContaining({ adapter: 'deepseek' }),
  );
  expect(trigger().querySelector('svg line')).not.toBeNull();
  trigger().click();
  flushSync();
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
  expect(slider).not.toBeNull();
  slider.value = '0';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  slider.dispatchEvent(new Event('change', { bubbles: true }));
  await settled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ modelProvider: 'deepseek', reasoningEffort: 'none' }),
  );
});

it.each([false, true])('只有开关的模型用同一菜单关闭和恢复默认（宽屏：%s）', async (wide) => {
  const toggle: ProviderCatalogModel = {
    ...model,
    id: 'qwen3.7-plus',
    model: 'qwen3.7-plus',
    displayName: 'Qwen3.7 Plus',
    reasoning: { type: 'toggle', offEffort: 'none' },
  };
  const { bridge } = render({
    model: toggle,
    providerId: 'opencode-go',
    providerEnv: { OPENCODE_GO_API_KEY: 'mock-key' },
    effort: null,
    wide,
  });
  await loaded(toggle.displayName);
  if (wide) {
    const reasoning = [...document.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label')?.includes(m.model_selector_reasoning()),
    );
    expect(reasoning).toBeDefined();
    reasoning!.click();
    flushSync();
  } else {
    openModelMenu();
  }
  expect(document.querySelector('input[type="range"]')).toBeNull();
  const tab = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
    .find((item) => item.textContent?.trim() === label);
  expect(tab(m.model_selector_default())?.getAttribute('aria-selected')).toBe('true');
  tab(m.reasoning_effort_none())!.click();
  await settled();
  expect(tab(m.reasoning_effort_none())?.getAttribute('aria-selected')).toBe('true');
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: toggle.model, reasoningEffort: 'none' }),
  );
  tab(m.model_selector_default())!.click();
  await settled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: toggle.model, reasoningEffort: null }),
  );
  expect(tab(m.model_selector_default())?.getAttribute('aria-selected')).toBe('true');
});

const speedModel: ProviderCatalogModel = {
  ...model,
  serviceTiers: [{ id: 'priority', name: 'Fast', description: '' }],
  defaultServiceTier: 'priority',
};

async function selectSpeed(label: string) {
  trigger().click();
  flushSync();
  const option = [...document.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === label,
  );
  expect(option).toBeDefined();
  option!.click();
  await settled();
}

it.each([
  ['Fast', 'priority'],
  [m.model_selector_standard(), 'default'],
])('已有会话切换到 %s 时显式传递档位 %s', async (label, tier) => {
  const { bridge } = render({
    model: speedModel,
    active: true,
    serviceTier: tier === 'priority' ? 'default' : 'priority',
  });
  await loaded();
  await selectSpeed(label);
  expect(bridge.modelConfigurationWrite).not.toHaveBeenCalled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith({
    threadId: 'thread-a',
    model: model.model,
    modelProvider: 'openai',
    serviceTier: tier,
    reasoningEffort: 'medium',
  });
});

it('未创建会话时只保存默认速度，不重载其它线程', async () => {
  const { bridge } = render({ model: speedModel, serviceTier: 'default', active: false });
  await loaded();
  await selectSpeed('Fast');
  expect(bridge.modelConfigurationWrite).toHaveBeenCalled();
  expect(bridge.selectThreadModelConfiguration).not.toHaveBeenCalled();
});

it('窄屏把推理和速度控件放在当前模型行下面，随列表滚动', async () => {
  render({ model: speedModel });
  await loaded();
  openModelMenu();

  const dialogs = document.querySelectorAll('[role="dialog"]');
  expect(dialogs).toHaveLength(1);
  const dialog = dialogs[0]!;
  const scrollArea = dialog.querySelector('.overflow-y-auto')!;
  expect(scrollArea.textContent).toContain('GPT-5.2');
  const slider = dialog.querySelector('input[type="range"]')!;
  const speed = dialog.querySelector('[role="tablist"]')!;
  expect(slider).not.toBeNull();
  expect(speed).not.toBeNull();
  expect(scrollArea.contains(slider)).toBe(true);
  expect(scrollArea.contains(speed)).toBe(true);
  const settings = slider?.closest('[data-selected-model-settings]');
  expect(settings?.previousElementSibling?.textContent).toContain(speedModel.displayName);
  expect(speed?.closest('[data-selected-model-settings]')).toBe(settings);
  expect(speed?.previousElementSibling?.matches('.text-text-tertiary')).toBe(true);
  expect(settings?.textContent).toContain(m.model_selector_reasoning_short());
  expect(settings?.querySelectorAll('[data-current-effort]')).toHaveLength(1);
  expect(settings?.querySelector('[data-current-effort]')?.textContent?.trim())
    .toBe(m.reasoning_effort_medium());
  expect(settings?.querySelector('[data-effort-label-sizer]')).toBeNull();
});

it('保存强度时锁住整组选项，但不让模型行和滑轨变淡', async () => {
  const { bridge } = render();
  let finish!: () => void;
  bridge.selectThreadModelConfiguration.mockImplementationOnce(
    (params) => new Promise((resolve) => (finish = () => resolve(params))),
  );
  await loaded();
  trigger().click();
  flushSync();
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
  slider.value = '0';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  slider.dispatchEvent(new Event('change', { bubbles: true }));
  flushSync();
  const group = slider.closest('fieldset')!;
  expect(group.disabled).toBe(true);
  expect(group.getAttribute('aria-busy')).toBe('true');
  expect(slider.parentElement!.classList.contains('opacity-50')).toBe(false);
  const model = [...document.querySelectorAll('fieldset button')].find((button) =>
    button.textContent?.includes('GPT-5.2'),
  )!;
  expect(model.matches(':disabled')).toBe(true);
  expect(model.classList.contains('opacity-50')).toBe(false);
  finish();
  await settled();
  expect(group.disabled).toBe(false);
  expect(model.matches(':disabled')).toBe(false);
});

it('线程重载失败明确显示错误，不把全局保存成功当成切档成功', async () => {
  const { bridge } = render({ model: speedModel, active: true, serviceTier: 'default' });
  bridge.selectThreadModelConfiguration.mockRejectedValueOnce(new Error('速度切换未生效'));
  await loaded();
  await selectSpeed('Fast');
  expect(document.body.textContent).toContain('速度切换未生效');
});

it('切换速度后弹窗保持打开，方便继续调整推理或模型', async () => {
  render({ model: speedModel, active: true, serviceTier: 'default' });
  await loaded();
  await selectSpeed('Fast');
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
});

it('无推理档位时触发按钮按当前供应商自适应显示图标，自定义供应商回退到兜底图标，分组标题旁显示供应商图标', async () => {
  render({
    providerId: 'deepseek',
    model: { ...deepseekModel, reasoning: { type: 'unsupported' } },
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key', CUSTOM_BASE_URL: 'https://custom.example/v1' },
  });
  await loaded('DeepSeek Flash');
  expect(trigger().querySelector('svg[data-icon="model-picker"]')).toBeNull();
  expect(trigger().innerHTML).toContain('deepseek.svg');

  trigger().click();
  flushSync();
  const deepseekHeader = [...document.querySelectorAll('fieldset span.truncate')].find(
    (el) => el.textContent?.trim() === 'DeepSeek',
  )?.parentElement;
  expect(deepseekHeader?.innerHTML).toContain('deepseek.svg');
});

it('没有速度能力的模型重载时显式清除旧档位', async () => {
  const { bridge } = render({ active: true, serviceTier: 'priority' });
  await loaded();
  trigger().click();
  flushSync();
  const option = [...document.querySelectorAll('button')].find(
    (button) => button.textContent?.includes('GPT-5.2') && !button.hasAttribute('aria-busy'),
  );
  expect(option).toBeDefined();
  option!.click();
  await settled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ serviceTier: null }),
  );
});

it('DeepSeek 的动态能力驱动手机仪表，不增加档位文字', async () => {
  render({ providerId: 'deepseek', model: deepseekModel, effort: 'high' });
  await loaded('DeepSeek Flash');
  expect(trigger().querySelector('svg')).not.toBeNull();
  expect(trigger().querySelectorAll('svg circle[data-effort-stop]')).toHaveLength(1);
  expect(trigger().querySelector('svg circle[data-effort-stop="max"]')).not.toBeNull();
  expect(trigger().textContent?.trim()).toBe('');
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_high());
});

it('未提供能力时不拿默认档位或其它提供商的能力生成仪表', async () => {
  render({
    providerId: 'deepseek',
    model: { ...deepseekModel, reasoning: { type: 'unknown' } },
    effort: 'high',
  });
  await loaded('DeepSeek Flash');
  expect(trigger().innerHTML).toContain('deepseek.svg');
  expect(trigger().querySelector('svg line')).toBeNull();
  trigger().click();
  flushSync();
  expect(document.querySelector('input[type="range"]')).toBeNull();
});

it('窄屏右侧只显示当前档位，调回默认档仍保留无障碍说明', async () => {
  const { bridge } = render({
    providerId: 'deepseek',
    model: deepseekModel,
    effort: null,
  });
  await loaded('DeepSeek Flash');
  openModelMenu();
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
  const value = document.querySelector('[data-current-effort]')!;
  expect(value.textContent?.trim()).toBe(m.reasoning_effort_high());
  expect(slider.getAttribute('aria-valuetext')).toBe(
    m.model_selector_reasoning_default_label({ effort: m.reasoning_effort_high() }),
  );
  expect(bridge.selectThreadModelConfiguration).not.toHaveBeenCalled();
  await selectReasoning(1);
  expect(value.textContent?.trim()).toBe(m.reasoning_effort_low());
  expect(slider.getAttribute('aria-valuetext')).toBe(m.reasoning_effort_low());
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ reasoningEffort: 'low' }),
  );
  await selectReasoning(2);
  expect(value.textContent?.trim()).toBe(m.reasoning_effort_high());
  expect(slider.getAttribute('aria-valuetext')).toBe(
    m.model_selector_reasoning_default_label({ effort: m.reasoning_effort_high() }),
  );
});

it('桌面档位按钮只显示当前档位，不显示默认徽标', async () => {
  render({ effort: 'medium', wide: true });
  await loaded();
  const reasoning = [...document.querySelectorAll('button')].find((button) =>
    button.getAttribute('aria-label')?.startsWith(`${m.model_selector_reasoning()}：`),
  )!;
  expect(reasoning.textContent?.trim()).toBe(m.reasoning_effort_medium());
  expect(reasoning.title).toBe(m.reasoning_effort_medium());
  expect(reasoning.getAttribute('aria-label')).toBe(
    `${m.model_selector_reasoning()}：${m.reasoning_effort_medium()}`,
  );
});

it('目录未声明默认值时保持未指定，用户选择后再显示选中档位', async () => {
  const { bridge } = render({
    providerId: 'deepseek',
    model: {
      ...deepseekModel,
      reasoning: {
        ...(deepseekModel.reasoning as Extract<
          ProviderCatalogModel['reasoning'],
          { type: 'supported' }
        >),
        defaultEffort: null,
      },
    },
    effort: null,
  });
  await loaded('DeepSeek Flash');
  expect(trigger().querySelector('svg')).not.toBeNull();
  expect(trigger().getAttribute('aria-label')).toContain(m.model_selector_reasoning_unset());
  trigger().click();
  flushSync();
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
  expect(slider).not.toBeNull();
  expect(slider.getAttribute('aria-valuetext')).toBe(m.model_selector_reasoning_unset());
  slider.value = '2';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  slider.dispatchEvent(new Event('change', { bubbles: true }));
  await settled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ threadId: 'thread-a', reasoningEffort: 'high' }),
  );
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_high());
});

const miniModel: ProviderCatalogModel = {
  ...model,
  id: 'gpt-5.4-mini',
  model: 'gpt-5.4-mini',
  displayName: 'GPT-5.4 Mini',
  isDefault: false,
  reasoning: {
    type: 'supported',
    options: ['minimal', 'low', 'medium'].map((reasoningEffort) => ({
      reasoningEffort,
      description: '',
    })),
    defaultEffort: 'medium',
    inputAliases: {},
  },
};

function installSecondModel(bridge: ReturnType<typeof render>['bridge'], second = miniModel) {
  bridge.providerModelCatalog.mockImplementation(async (providerId) => ({
    providerId,
    models: providerId === 'openai' ? [model, second] : [],
  }));
  window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'refresh' } }));
}

function selectedInlineSettings() {
  return document.querySelector('button.app-list-row:has(.lucide-check) + [data-selected-model-settings]');
}

async function selectReasoning(index: number) {
  openModelMenu();
  const slider = selectedInlineSettings()?.querySelector<HTMLInputElement>('input[type="range"]')!;
  slider.value = String(index);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  slider.dispatchEvent(new Event('change', { bubbles: true }));
  await settled();
}

it('手机切换模型后保持同一个面板打开，可以继续调档，再手动关闭', async () => {
  const { bridge } = render({ catalogs: { openai: [model, miniModel] } });
  await loaded();
  openModelMenu();
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog).not.toBeNull();

  expect(selectedInlineSettings()?.nextElementSibling?.textContent).toContain(miniModel.displayName);
  expect(selectedInlineSettings()?.previousElementSibling?.classList.contains('mt-0.5')).toBe(false);
  expect(selectedInlineSettings()?.nextElementSibling?.classList.contains('mt-0.5')).toBe(true);
  expect(selectedInlineSettings()?.classList.contains('mb-1')).toBe(false);

  await selectModel(miniModel.displayName);
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
  expect(document.querySelector('[role="dialog"]')).toBe(dialog);
  expect(trigger().getAttribute('aria-label')).toContain(miniModel.displayName);
  expect(selectedInlineSettings()?.previousElementSibling?.textContent).toContain(miniModel.displayName);
  expect(selectedInlineSettings()?.previousElementSibling?.classList.contains('mt-0.5')).toBe(true);
  await selectReasoning(0);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: miniModel.model, reasoningEffort: 'minimal' }),
  );

  const close = [...dialog!.querySelectorAll('button')].find(
    (button) => button.getAttribute('aria-label') === m.common_close(),
  );
  expect(close).toBeDefined();
  close!.click();
  flushSync();
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
});

it('桌面独立模型菜单切换成功后仍自动收起', async () => {
  render({ wide: true, catalogs: { openai: [model, miniModel] } });
  await loaded();
  await selectModel(miniModel.displayName);
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  expect(trigger().textContent?.trim()).toBe(miniModel.displayName);
  openModelMenu();
  expect(document.querySelector('[data-selected-model-settings]')).toBeNull();
  expect(document.querySelector('input[type="range"]')).toBeNull();
});

it('同供应商切换到不支持当前思考强度的模型时，使用新模型默认值', async () => {
  const { bridge } = render({ effort: 'high' });
  installSecondModel(bridge);
  await loaded();
  await selectModel(miniModel.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ threadId: 'thread-a', reasoningEffort: null }),
  );
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_medium());
});

it('即使目标模型也支持旧档位，仍各自记住显式选择且不写入全局设置', async () => {
  const { bridge, session } = render({ effort: null });
  installSecondModel(bridge);
  await loaded();
  await selectReasoning(0); // GPT-5.2：低
  await selectModel(miniModel.displayName);
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_medium());
  await selectReasoning(0); // GPT-5.4 Mini：最低
  await selectModel(model.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: model.model, reasoningEffort: 'low' }),
  );
  await selectModel(miniModel.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: miniModel.model, reasoningEffort: 'minimal' }),
  );

  session.set('current', { threadId: 'thread-b', streamedText: '', running: false });
  await loaded();
  await selectModel(miniModel.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({
      threadId: 'thread-b',
      model: miniModel.model,
      reasoningEffort: null,
    }),
  );
  expect(bridge.modelConfigurationWrite).not.toHaveBeenCalled();
});

it('目录不再支持记住的档位时，下次切回交给模型默认值', async () => {
  const { bridge } = render({ effort: null });
  const reasoning = miniModel.reasoning as Extract<
    ProviderCatalogModel['reasoning'],
    { type: 'supported' }
  >;
  installSecondModel(bridge, {
    ...miniModel,
    reasoning: {
      ...reasoning,
      options: [{ reasoningEffort: 'none', description: '' }, ...reasoning.options],
    },
  });
  await loaded();
  await selectModel(miniModel.displayName);
  await selectReasoning(0);
  await selectModel(model.displayName);
  await selectModel(miniModel.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: miniModel.model, reasoningEffort: 'none' }),
  );
  await selectModel(model.displayName);
  installSecondModel(bridge);
  await loaded();
  await selectModel(miniModel.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: miniModel.model, reasoningEffort: null }),
  );
});

it('调档失败不覆盖之前已经记住的档位', async () => {
  const { bridge } = render({ effort: null });
  installSecondModel(bridge);
  await loaded();
  await selectReasoning(0); // 低

  bridge.selectThreadModelConfiguration.mockRejectedValueOnce(new Error('强度切换未生效'));
  await selectReasoning(2); // 高
  expect(document.body.textContent).toContain('强度切换未生效');
  expect(trigger().getAttribute('aria-label')).toContain(m.reasoning_effort_low());

  await selectModel(miniModel.displayName);
  await selectModel(model.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ model: model.model, reasoningEffort: 'low' }),
  );
});

it('运行中仍可选择模型，并立即更新选中态', async () => {
  const { bridge } = render({ active: true, running: true });
  installSecondModel(bridge);
  await loaded();
  await selectModel(miniModel.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ model: miniModel.model }),
  );
  expect(trigger().getAttribute('aria-label')).toContain(miniModel.displayName);
});
