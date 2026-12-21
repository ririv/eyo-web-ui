import { describe, expect, it } from 'vitest';
import { resolveApplicationPluginConfiguration } from './applicationConfiguration';
import type { AppPluginManifest } from './types';

const manifest: AppPluginManifest = {
  id: 'configured',
  version: '1',
  capabilities: [],
  icon: { mount() {} },
  name: { en: 'Configured', zh: '配置' },
  description: { en: '', zh: '' },
  configuration: {
    fields: [
      {
        type: 'boolean',
        key: 'labels',
        label: { en: '', zh: '' },
        description: { en: '', zh: '' },
        defaultValue: true,
      },
      {
        type: 'image',
        key: 'image',
        label: { en: '', zh: '' },
        description: { en: '', zh: '' },
        defaultValue: { type: 'none' },
      },
    ],
  },
};

describe('来源无关的应用包配置', () => {
  it('缺少保存记录时使用清单默认值', () => {
    expect(resolveApplicationPluginConfiguration(manifest, null)).toEqual({
      labels: true,
      image: { type: 'none' },
    });
  });
  it('校验布尔与本地图片配置，并保留新增字段的默认值', () => {
    const image = { type: 'local', assetId: 'image-1', name: 'a.png' };
    expect(resolveApplicationPluginConfiguration(manifest, { image })).toEqual({
      labels: true,
      image,
    });
    expect(resolveApplicationPluginConfiguration(manifest, { labels: false, image })).toEqual({
      labels: false,
      image,
    });
  });
  it('拒绝外部存储中的类型错配或未知字段', () => {
    expect(() => resolveApplicationPluginConfiguration(manifest, { labels: 'true' })).toThrow(
      '布尔配置无效',
    );
    expect(() => resolveApplicationPluginConfiguration(manifest, { unknown: true })).toThrow(
      '未知字段',
    );
    expect(() => resolveApplicationPluginConfiguration(manifest, [])).toThrow('配置无效');
  });
  it('只按清单显式字段声明解析字段更名与移除', () => {
    const schema: AppPluginManifest = {
      ...manifest,
      configuration: {
        ...manifest.configuration!,
        renamedKeys: [{ from: 'oldLabels', to: 'labels' }],
        removedKeys: ['removed'],
      },
    };
    expect(resolveApplicationPluginConfiguration(schema, { oldLabels: false, removed: 1 })).toEqual(
      { labels: false, image: { type: 'none' } },
    );
  });
});
