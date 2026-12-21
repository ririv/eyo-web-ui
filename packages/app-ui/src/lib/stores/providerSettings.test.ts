// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { settings } from './settings.svelte';
import type { BridgeClient } from '../appServer';
import type { ModelConnectionForm, ModelConnectionSaveResult } from '../appServer/api/config';
import { mockSavedModelEnv } from '../bridge/mock/settings/modelConnection';

it('只提交一次模型连接表单，采用宿主返回的环境快照', async () => {
  let env = { CUSTOM_PATH: '/old', OTHER_KEY: 'old' };
  const saveModelConnection = vi.fn(async (form: ModelConnectionForm) => ({
    type: 'saved',
    env: mockSavedModelEnv(env, form),
  }));
  const modelConfigurationWrite = vi.fn();
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    modelConfigurationWrite,
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    saveModelConnection,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  env = { CUSTOM_PATH: '/new', OTHER_KEY: 'new' };
  settings.setApiKey('test-key');
  await settings.saveProviderSettings();
  expect(saveModelConnection).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    providerId: 'deepseek', apiKey: 'test-key',
  }));
  expect(modelConfigurationWrite).not.toHaveBeenCalled();
  expect(settings.committedProviderEnvironment(bridge)).toMatchObject({
    CUSTOM_PATH: '/new', OTHER_KEY: 'new', DEEPSEEK_API_KEY: 'test-key',
  });
});

it('保存期间继续编辑不解除保存锁，结束后保留新草稿', async () => {
  const pending = Promise.withResolvers<ModelConnectionSaveResult>();
  const write = vi.fn(() => pending.promise);
  const bridge = {
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    saveModelConnection: write,
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setApiKey('first');
  const saving = settings.saveProviderSettings();
  await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
  settings.setApiKey('next');
  expect(settings.providerSaveState).toBe('saving');
  await expect(settings.saveProviderSettings()).rejects.toThrow('正在保存');
  expect(() => settings.setEditingProvider('openai')).toThrow('正在保存');
  pending.resolve({ type: 'saved', env: {} });
  await saving;
  expect(settings.apiKey).toBe('next');
  expect(settings.providerSettingsModified).toBe(true);
  expect(settings.providerSaveState).toBe('idle');
  await settings.saveProviderSettings();
  expect(settings.providerSettingsModified).toBe(false);
});

it('未确认保存成功时保留草稿，不发布成功版本', async () => {
  const confirmation = Promise.withResolvers<ModelConnectionSaveResult>();
  const saveModelConnection = vi.fn(() => confirmation.promise);
  const bridge = {
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    saveModelConnection,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setApiKey('test-new-key');
  const revision = settings.providerConfigurationRevision;
  const saving = settings.saveProviderSettings();
  const failure = expect(saving).rejects.toMatchObject({
    step: 'environment',
  });
  await vi.waitFor(() => expect(saveModelConnection).toHaveBeenCalledOnce());
  expect(settings.providerConfigurationRevision).toBe(revision);
  confirmation.resolve({ type: 'environmentFailed' });
  await failure;
  expect(settings.providerConfigurationRevision).toBe(revision);
  expect(settings.providerSettingsModified).toBe(true);
  expect(settings.providerSaveState).toBe('idle');
});
