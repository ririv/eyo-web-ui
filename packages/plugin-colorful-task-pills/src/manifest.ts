import { AppPluginCapability, createSvgPluginIcon, defineAppPluginManifest } from '@ririv/app-plugin-runtime';

export const colorfulTaskPillsPluginManifest = defineAppPluginManifest({
  id: 'infinity.colorful-task-pills',
  version: '0.0.1',
  name: { en: 'Colorful task pills', zh: '彩色任务胶囊' },
  description: {
    en: 'Colors chat task pills and blends their colors into the More button.',
    zh: '为会话任务胶囊分配颜色，「更多」按钮混合当前任务色。',
  },
  icon: createSvgPluginIcon([
    { d: 'M6.5 3h8a3.5 3.5 0 0 1 0 7h-8a3.5 3.5 0 0 1 0-7Z', fill: '#9B6BF2' },
    { d: 'M9.5 14h8a3.5 3.5 0 0 1 0 7h-8a3.5 3.5 0 0 1 0-7Z', fill: '#F0609E' },
    { d: 'M5 6.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0', fill: '#ffffff' },
    { d: 'M8 17.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0', fill: '#ffffff' },
  ]),
  capabilities: [AppPluginCapability.AppContributions],
});
