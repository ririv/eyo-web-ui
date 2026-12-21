import { describe, expect, it, vi } from 'vitest';
import { BuildFeature, resolveBuildFeatures, resolveDevBuildFeatures } from './buildFeatures';
import {
  isFeatureEnabled,
  resolveFeatureAvailability,
} from './developmentFeatures';

describe('构建功能', () => {
  it.each([resolveBuildFeatures, resolveDevBuildFeatures])('插件包市场只在显式指定时开启', (resolve) => {
    expect(resolve(undefined)).not.toContain(BuildFeature.PluginMarketplace);
    expect(resolve('experimental')).not.toContain(BuildFeature.PluginMarketplace);
    expect(resolve('plugin-marketplace')).toContain(BuildFeature.PluginMarketplace);
  });

  it('未指定功能时不启用任何实验性功能', () => {
    expect(resolveBuildFeatures(undefined)).toEqual([]);
    expect(resolveBuildFeatures('')).toEqual([]);
    expect(isFeatureEnabled(BuildFeature.RemoteCodexSsh)).toBe(false);
  });

  it('实验性功能组包含且仅包含约定的功能', () => {
    expect(resolveBuildFeatures('experimental')).toEqual([
      'anthropic-messages', 'app-plugins', 'chatgpt-login', 'dictionary', 'remote-codex',
    ]);
  });

  it.each([BuildFeature.ChatGptLogin, BuildFeature.Dictionary])(
    '%s 可以单独选入并由实验性功能开关关闭', (feature) => {
      expect(resolveBuildFeatures(feature)).toEqual([feature]);
      expect(resolveDevBuildFeatures(undefined)).toContain(feature);
      const storage = { getItem: vi.fn<Storage['getItem']>().mockReturnValue('disabled') };
      expect(resolveFeatureAvailability([feature], 'mock-development', storage).enabledFeatures).toEqual([]);
    },
  );

  it('可以单独选功能，或混用组和功能且不重复', () => {
    expect(resolveBuildFeatures('remote-codex, app-plugins')).toEqual([
      'remote-codex', 'app-plugins',
    ]);
    expect(resolveBuildFeatures('experimental, remote-codex')).toEqual(resolveBuildFeatures('experimental'));
  });

  it('VNC 是独立功能，不随实验组或 Mock 开关启用和关闭', () => {
    expect(resolveBuildFeatures('vnc')).toEqual([BuildFeature.Vnc]);
    expect(resolveBuildFeatures('experimental')).not.toContain(BuildFeature.Vnc);
    const storage = { getItem: vi.fn<Storage['getItem']>().mockReturnValue('disabled') };
    expect(resolveFeatureAvailability(resolveBuildFeatures('experimental,vnc'), 'mock-development', storage))
      .toEqual({ enabledFeatures: [BuildFeature.Vnc], control: { type: 'available', enabled: false } });
  });

  it.each(['unknown', 'Experimental', 'experimental,', 'file-browser'])('未知或空的功能名 %s 使构建失败', (value) => {
    expect(() => resolveBuildFeatures(value)).toThrow('EYO_BUILD_FEATURES 包含未知功能或功能组');
  });
});

describe('实验性功能的 Mock 开关', () => {
  it('只能关闭或恢复构建中已经选定的功能', () => {
    const built = resolveBuildFeatures('remote-codex');
    const storage = { getItem: vi.fn<Storage['getItem']>().mockReturnValue(null) };
    expect(resolveFeatureAvailability(built, 'mock-development', storage)).toEqual({
      enabledFeatures: [BuildFeature.RemoteCodexSsh],
      control: { type: 'available', enabled: true },
    });
    storage.getItem.mockReturnValue('disabled');
    expect(resolveFeatureAvailability(built, 'mock-development', storage)).toEqual({
      enabledFeatures: [],
      control: { type: 'available', enabled: false },
    });
    storage.getItem.mockReturnValue(null);
    const restored = resolveFeatureAvailability(built, 'mock-development', storage).enabledFeatures;
    expect(isFeatureEnabled(BuildFeature.RemoteCodexSsh, restored)).toBe(true);
    expect(isFeatureEnabled(BuildFeature.AnthropicMessages, restored)).toBe(false);
    expect(isFeatureEnabled(BuildFeature.ApplicationPlugins, restored)).toBe(false);
  });

  it('开发版没有选中的功能时不读调试偏好，也不显示开关', () => {
    const storage = { getItem: vi.fn<Storage['getItem']>() };
    expect(resolveFeatureAvailability([], 'mock-development', storage)).toEqual({
      enabledFeatures: [],
      control: { type: 'unavailable' },
    });
    expect(storage.getItem).not.toHaveBeenCalled();
  });

  it('非 Mock 的开发页面与生产构建都不读调试偏好', () => {
    const storage = { getItem: vi.fn<Storage['getItem']>().mockReturnValue('disabled') };
    const built = resolveBuildFeatures('experimental');
    expect(resolveFeatureAvailability(built, 'standard', storage)).toEqual({
      enabledFeatures: built,
      control: { type: 'unavailable' },
    });
    expect(storage.getItem).not.toHaveBeenCalled();
  });
});
