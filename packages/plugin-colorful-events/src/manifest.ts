import { AppPluginCapability, defineAppPluginManifest } from '@ririv/app-plugin-runtime';
import { colorfulEventsIcon } from './icon';

export const colorfulEventsPluginManifest = defineAppPluginManifest({
  id: 'infinity.colorful-events',
  version: '0.0.1',
  name: Object.freeze({ en: 'Colorful events', zh: '彩色事件' }),
  description: Object.freeze({
    en: 'Provides a theme that adds category colors to chat events.',
    zh: '提供为聊天事件增加类别配色的主题。',
  }),
  icon: colorfulEventsIcon,
  capabilities: [AppPluginCapability.Theme],
  configuration: Object.freeze({
    removedKeys: Object.freeze(['colorText', 'colorLines']),
    fields: Object.freeze([]),
  }),
});
