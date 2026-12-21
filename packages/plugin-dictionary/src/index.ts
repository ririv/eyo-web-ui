import { mount, unmount } from 'svelte';
import { defineAppPlugin, UiSlot, type UiDispose, type UiRenderer } from '@ririv/app-plugin-runtime';
import { dictionaryManifest, DICTIONARY_PANEL_ID } from './manifest';
import type { DictionaryPort } from './contract';
import DictionaryPanel from './DictionaryPanel.svelte';
import DictionarySettings from './DictionarySettings.svelte';

export function mountDictionarySettings(container: HTMLElement, options: import('svelte').ComponentProps<typeof DictionarySettings>): UiDispose {
  const settings = mount(DictionarySettings, { target: container, props: options });
  return () => unmount(settings);
}

export function createDictionaryPlugin({ registerReader, ...options }: {
  registerReader: (mountView: (container: HTMLElement) => UiDispose) => { renderer: UiRenderer<unknown>; dispose: () => void };
  port: DictionaryPort;
  readTerm: () => { term: string; revision: number } | null;
  readPanelHeading: () => string | null;
  setHeading: (heading: string) => void;
  readSources: () => readonly string[];
  readLanguage: () => 'en' | 'zh';
}) {
  return defineAppPlugin({
    ...dictionaryManifest,
    apply(context) {
      const reader = registerReader((container) => {
        const panel = mount(DictionaryPanel, { target: container, props: options });
        return () => unmount(panel);
      });
      const content = { name: UiSlot.RightPanelContent, entryId: DICTIONARY_PANEL_ID } as const;
      context.uiSlots.register(context, { name: content.name, id: content.entryId, renderer: reader.renderer });
      context.appContributions.register(context, {
        type: 'rightPanel', id: DICTIONARY_PANEL_ID, title: dictionaryManifest.name,
        icon: dictionaryManifest.icon, content, allowMultiple: false,
      });
      return reader.dispose;
    },
  });
}
