import { describe, expect, it, vi } from 'vitest';
import { createPluginInfrastructure } from './pluginInfrastructure';

describe('插件基础设施启动', () => {
  it('统一管理器只启动一次并投影 ready 状态', async () => {
    const start = vi.fn().mockResolvedValue(undefined);
    const states: string[] = [];
    const infrastructure = createPluginInfrastructure(
      { start, prepareCapability: vi.fn() },
      (state) => states.push(state.type),
    );
    await Promise.all([infrastructure.start(), infrastructure.ready()]);
    expect(start).toHaveBeenCalledOnce();
    expect(states).toEqual(['ready']);
  });

  it('目录读取失败保留失败状态，ready 显式抛出', async () => {
    const error = new Error('registry unavailable');
    const states: string[] = [];
    const infrastructure = createPluginInfrastructure(
      { start: vi.fn().mockRejectedValue(error), prepareCapability: vi.fn() },
      (state) => states.push(state.type),
    );
    await infrastructure.start();
    expect(states).toEqual(['failed']);
    await expect(infrastructure.ready()).rejects.toBe(error);
  });

  it('主题预加载交给同一个包管理器，不自行加载内置目录', async () => {
    const prepareCapability = vi.fn().mockResolvedValue(undefined);
    const infrastructure = createPluginInfrastructure(
      { start: vi.fn(), prepareCapability },
      () => undefined,
    );
    await infrastructure.prepare('theme');
    expect(prepareCapability).toHaveBeenCalledExactlyOnceWith('theme');
  });
});
