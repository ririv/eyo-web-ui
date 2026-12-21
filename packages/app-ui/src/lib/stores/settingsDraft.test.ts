// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { settings } from './settings.svelte';
import type { BridgeClient } from '../appServer';
import type { UserInstructionsSnapshot } from '../appServer/api/user-instructions';

it('列表只标记保存过的密钥，编辑提供商不写入当前模型配置', async () => {
  const bridge = {
    loadUserEnv: async () => ({ DEEPSEEK_API_KEY: 'test-only-key' }),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'agentsMd', text: '' }),
    modelConfigurationWrite: vi.fn(),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  expect(settings.hasSavedProviderKey('deepseek')).toBe(true);
  expect(settings.hasSavedProviderKey('anthropic')).toBe(false);
  settings.setEditingProvider('anthropic');
  settings.setApiKey('unsaved-test-key');
  expect(settings.hasSavedProviderKey('anthropic')).toBe(false);
  expect(bridge.modelConfigurationWrite).not.toHaveBeenCalled();
  settings.discardProviderSettings();
});

it('保存响应保留新草稿，并更新下一次保存的文件基准', async () => {
  const pending = Promise.withResolvers<UserInstructionsSnapshot>();
  const write = vi
    .fn()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue({ source: 'agentsMd', text: '新草稿' });
  const bridge = {
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'agentsMd', text: '初始' }),
    userInstructionsWrite: write,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setUserInstructions('提交的内容');
  const saving = settings.saveUserInstructions();
  settings.setUserInstructions('新草稿');
  pending.resolve({ source: 'agentsMd', text: '提交的内容' });
  await saving;
  expect(settings.userInstructions).toBe('新草稿');
  expect(settings.savedUserInstructions).toBe('提交的内容');
  await settings.saveUserInstructions();
  expect(write).toHaveBeenLastCalledWith({ source: 'agentsMd', text: '提交的内容' }, '新草稿');
});
