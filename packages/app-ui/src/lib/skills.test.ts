import { describe, expect, it, vi } from 'vitest';
import { skillDisplayInfo } from './skills';
import type { BridgeClient } from './appServer';

describe('skillDisplayInfo', () => {
  it('区分列表短介绍和文档的完整简介', async () => {
    const bridge = {} as BridgeClient;
    const skill = await skillDisplayInfo(bridge, {
      name: 'example',
      description: '用于详情页的完整简介。',
      interface: { shortDescription: '列表简介', iconSmallUrl: null, iconLargeUrl: null },
      path: '/skills/example/SKILL.md',
      scope: 'user',
      enabled: true,
      pluginId: null,
    });
    expect(skill.description).toBe('列表简介');
    expect(skill.documentDescription).toBe('用于详情页的完整简介。');
  });

  it('标签与正文按需共享一次读取，来源不由 user scope 推断', async () => {
    const fsReadFile = vi.fn(async () => ({
      dataBase64: btoa('---\nmetadata:\n  origin: frontend\n---\n# Test'),
    }));
    const skill = await skillDisplayInfo({ fsReadFile }, {
      name: 'example', path: '/example/SKILL.md', scope: 'user', description: 'test',
      enabled: true, pluginId: null,
    });
    expect(fsReadFile).not.toHaveBeenCalled();
    const [badge, detail] = await Promise.all([skill.loadDocument(), skill.loadDocument()]);
    expect(badge.origin).toBe('frontend');
    expect(detail.body).toBe('# Test');
    expect(fsReadFile).toHaveBeenCalledTimes(1);
  });
});
