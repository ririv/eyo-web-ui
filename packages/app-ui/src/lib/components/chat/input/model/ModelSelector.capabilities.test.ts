// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { mockOpenCodeGoCatalog } from '$lib/bridge/mock/fixtures/modelList';
import { loaded, openModelMenu, render, selectModel, settled } from './modelSelectorTestHarness';

const connections: { providerId: string; providerEnv: Record<string, string> }[] = [
  { providerId: 'opencode-go', providerEnv: { OPENCODE_GO_API_KEY: 'mock-key' } },
  { providerId: 'custom', providerEnv: { CUSTOM_BASE_URL: 'http://localhost:8080/v1', CUSTOM_WIRE_API: 'responses' } },
];

it.each(connections)('$providerId 按当前模型公布的档位调节推理，并同步输入框的图片能力', async ({ providerId, providerEnv }) => {
  const [flash, pro] = mockOpenCodeGoCatalog();
  const { bridge, onModelSnapshot } = render({
    providerId, providerEnv, model: flash, effort: null,
    catalogs: { [providerId]: [flash, pro] },
  });
  await loaded(flash.displayName);
  expect(onModelSnapshot).toHaveBeenLastCalledWith({
    type: 'ready', threadId: 'thread-a', providerId, inputModalities: ['text', 'image'],
  });
  openModelMenu();
  // 切换动画期间旧面板仍在 DOM 内，只操作当前打勾的模型。
  const slider = () => document.querySelector<HTMLInputElement>(
    'button.app-list-row:has(.lucide-check) + [data-selected-model-settings] input[type="range"]',
  )!;
  expect(slider().max).toBe('2');
  slider().value = '2';
  slider().dispatchEvent(new Event('input', { bubbles: true }));
  slider().dispatchEvent(new Event('change', { bubbles: true }));
  await settled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenLastCalledWith(
    expect.objectContaining({ modelProvider: providerId, model: flash.model, reasoningEffort: 'max' }),
  );

  await selectModel(pro.displayName);
  expect(slider().max).toBe('1');
  expect(onModelSnapshot).toHaveBeenLastCalledWith({
    type: 'ready', threadId: 'thread-a', providerId, inputModalities: ['text'],
  });

  await selectModel(flash.displayName);
  expect(slider().value).toBe('2');
  expect(onModelSnapshot).toHaveBeenLastCalledWith({
    type: 'ready', threadId: 'thread-a', providerId, inputModalities: ['text', 'image'],
  });
});
