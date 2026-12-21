import { AppPluginCapability, createSvgPluginIcon, defineAppPluginManifest } from '@ririv/app-plugin-runtime';

export const DICTIONARY_PANEL_ID = 'dictionary.reader';

export const dictionaryManifest = defineAppPluginManifest({
  id: 'dictionary',
  version: '0.1.0',
  name: { en: 'Dictionary', zh: '词典' },
  description: {
    en: 'Look up terms from your local MDict dictionaries without leaving the conversation.',
    zh: '在会话中查阅本地 MDict 词典，不离开当前阅读位置。',
  },
  icon: createSvgPluginIcon([
    { d: 'M12 7c-2-2-5-3-9-2v14c4-1 7 0 9 2 2-2 5-3 9-2V5c-4-1-7 0-9 2Zm0 0v14', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7 },
  ]),
  capabilities: [AppPluginCapability.UiSlots, AppPluginCapability.AppContributions],
});
