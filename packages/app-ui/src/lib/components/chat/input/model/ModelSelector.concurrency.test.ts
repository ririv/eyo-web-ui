// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { publishModelSelectionChanged } from '$lib/appServer/runtime/model-selection';
import {
  deepseekModel, loaded, model, openModelMenu, render, selectModel, settled, trigger,
} from './modelSelectorTestHarness';

function renderSwitch(active = true) {
  return render({
    active,
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: { openai: [model], deepseek: [deepseekModel] },
  });
}

it('宽屏切换同名同 ID 的模型时，只有目标供应商的勾选位显示进度', async () => {
  const { bridge } = render({
    wide: true,
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: { openai: [model], deepseek: [model] },
  });
  const gate = Promise.withResolvers<void>();
  bridge.selectThreadModelConfiguration.mockImplementationOnce(async (selection) => {
    await gate.promise;
    return selection;
  });
  await loaded();
  openModelMenu();
  const rows = [...document.querySelectorAll<HTMLButtonElement>('button.app-list-row')]
    .filter((row) => row.textContent?.includes(model.displayName));
  expect(rows).toHaveLength(2);
  const current = rows.find((row) => row.querySelector('.lucide-check'))!;
  const target = rows.find((row) => row !== current)!;
  target.click();
  await settled();
  expect(target.querySelector('.lucide-loader')).not.toBeNull();
  expect(current.querySelector('.lucide-loader')).toBeNull();
  expect(current.querySelector('.lucide-check')).not.toBeNull();
  gate.resolve();
  await loaded();
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
});

it('会话 A 的慢切换不锁定 B，A 的迟到回执也不能解锁 B 的提交', async () => {
  const { bridge, session } = renderSwitch();
  const a = Promise.withResolvers<void>();
  const b = Promise.withResolvers<void>();
  bridge.selectThreadModelConfiguration.mockImplementation(async (selection) => {
    await (selection.threadId === 'thread-a' ? a.promise : b.promise);
    return selection;
  });
  await loaded();
  await selectModel(deepseekModel.displayName);
  session.set('current', { threadId: 'thread-b', streamedText: '', running: false });
  await loaded();
  openModelMenu();
  expect(document.querySelector<HTMLFieldSetElement>('fieldset')?.disabled).toBe(false);
  await selectModel(deepseekModel.displayName);
  expect(bridge.selectThreadModelConfiguration.mock.calls.map(([s]) => s.threadId))
    .toEqual(['thread-a', 'thread-b']);
  a.resolve();
  await settled();
  expect(trigger().getAttribute('aria-busy')).toBe('true');
  expect(trigger().getAttribute('aria-label')).toContain(model.displayName);
  b.resolve();
  await loaded(deepseekModel.displayName);
});

it('跨供应商重载期间离开再回到 A，等待宿主确认再读，不读取短暂卸载的线程', async () => {
  const { bridge, session } = renderSwitch();
  const a = Promise.withResolvers<void>();
  bridge.selectThreadModelConfiguration.mockImplementationOnce(async (selection) => {
    await a.promise;
    bridge.threadModelContext.mockResolvedValueOnce(selection);
    return selection;
  });
  await loaded();
  await selectModel(deepseekModel.displayName);
  session.set('current', { threadId: 'thread-b', streamedText: '', running: false });
  await loaded();
  session.set('current', { threadId: 'thread-a', streamedText: '', running: false });
  await settled();
  expect(bridge.threadModelContext.mock.calls).toEqual([['thread-a'], ['thread-b']]);
  expect(trigger().getAttribute('aria-busy')).toBe('true');
  a.resolve();
  await loaded(deepseekModel.displayName);
  expect(bridge.threadModelContext.mock.calls).toEqual([['thread-a'], ['thread-b'], ['thread-a']]);
});

it.each(['会话', '草稿'])('%s 输入栏重新挂载也会等正在保存的模型，无需旧组件接收通知', async (target) => {
  const { bridge, remount } = renderSwitch(target === '会话');
  const gate = Promise.withResolvers<void>();
  const confirmed = {
    model: deepseekModel.model, modelProvider: 'deepseek', reasoningEffort: null, serviceTier: null,
  };
  if (target === '会话') {
    bridge.selectThreadModelConfiguration.mockImplementationOnce(async (selection) => {
      await gate.promise;
      bridge.threadModelContext.mockResolvedValueOnce(confirmed);
      return selection;
    });
  } else {
    bridge.modelConfigurationWrite.mockImplementationOnce(async () => {
      await gate.promise;
      bridge.modelConfigurationRead.mockResolvedValueOnce(confirmed);
    });
  }
  const read = target === '会话' ? bridge.threadModelContext : bridge.modelConfigurationRead;
  await loaded();
  await selectModel(deepseekModel.displayName);
  await remount();
  expect(read).toHaveBeenCalledTimes(1);
  expect(trigger().getAttribute('aria-busy')).toBe('true');
  if (target === '会话') publishModelSelectionChanged('thread-a');
  gate.resolve();
  await loaded(deepseekModel.displayName);
  expect(read).toHaveBeenCalledTimes(2);
});

it('切模型前发出的上下文读取晚到，不覆盖已确认的跨供应商选择', async () => {
  const { bridge } = renderSwitch();
  await loaded();
  const before = await bridge.threadModelContext.mock.results[0]!.value;
  const stale = Promise.withResolvers<typeof before>();
  bridge.threadModelContext.mockReturnValueOnce(stale.promise);
  publishModelSelectionChanged('thread-a');
  await selectModel(deepseekModel.displayName);
  await loaded(deepseekModel.displayName);
  stale.resolve(before);
  await settled();
  expect(trigger().getAttribute('aria-label')).toContain(deepseekModel.displayName);
});

it('宿主通知先于切换回执时，等待写入结束并只读一次最终生效的模型', async () => {
  const { bridge } = renderSwitch();
  const gate = Promise.withResolvers<void>();
  bridge.selectThreadModelConfiguration.mockImplementationOnce(async (selection) => {
    bridge.threadModelContext.mockResolvedValueOnce(selection);
    publishModelSelectionChanged(selection.threadId);
    publishModelSelectionChanged(selection.threadId);
    await gate.promise;
    return { ...selection, modelProvider: 'openai', model: model.model, next: { type: 'pending', selection } };
  });
  await loaded();
  await selectModel(deepseekModel.displayName);
  expect(bridge.threadModelContext).toHaveBeenCalledTimes(1);
  gate.resolve();
  await loaded(deepseekModel.displayName);
  expect(bridge.threadModelContext).toHaveBeenCalledTimes(2);
});

it.each(['openai', 'deepseek'])('切到 %s 的其它模型时不继承上一个模型的速度档位', async (providerId) => {
  const current = { ...model, serviceTiers: [{ id: 'priority', name: 'Fast', description: '' }] };
  const target = {
    ...deepseekModel,
    serviceTiers: [{ id: 'flex', name: 'Flex', description: '' }],
  };
  const { bridge } = render({
    model: current, serviceTier: 'priority',
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: providerId === 'openai'
      ? { openai: [current, target] } : { openai: [current], deepseek: [target] },
  });
  await loaded();
  await selectModel(target.displayName);
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ model: target.model, modelProvider: providerId, serviceTier: null }),
  );
});
