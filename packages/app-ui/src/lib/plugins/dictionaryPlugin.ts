import { createModuleApplicationPlugin, defineAppPluginPackage, type UiRenderer } from '@ririv/app-plugin-runtime';
import { dictionaryManifest } from '@ririv/plugin-dictionary/manifest';
import type { createDictionaryPlugin, mountDictionarySettings } from '@ririv/plugin-dictionary';
import type { DictionaryPort } from '@ririv/plugin-dictionary/contract';
import type { BridgeClient } from '$lib/appServer';
import { callMobilePlatform } from '$lib/bridge/mobilePlatformRpc';
import DictionaryOrderList from '$lib/components/plugins/DictionaryOrderList.svelte';
import SearchField from '$lib/components/controls/SearchField.svelte';
import SettingsListAddButton from '../../views/settings/components/SettingsListAddButton.svelte';

export function dictionaryPort(client: BridgeClient): DictionaryPort {
  return {
    request: (command) => callMobilePlatform(client, 'dictionaryRequest', command),
    chooseLibrary: () => callMobilePlatform(client, 'dictionaryChooseLibrary', undefined),
  };
}

export function dictionaryPackage(options: Parameters<typeof createDictionaryPlugin>[0]) {
  return {
    defaultActivation: 'enabled' as const,
    package: createModuleApplicationPlugin(defineAppPluginPackage({
      type: 'package',
      manifest: dictionaryManifest,
      load: () => import('@ririv/plugin-dictionary'),
      adapt: (module) => ({ apply: module.createDictionaryPlugin(options).apply }),
    })),
  };
}

export function dictionarySettingsView(options: Omit<Parameters<typeof mountDictionarySettings>[1], 'OrderList' | 'AddButton' | 'SearchField'>): UiRenderer {
  return {
    async mount(host, _props, { signal }) {
      const { mountDictionarySettings } = await import('@ririv/plugin-dictionary');
      if (!signal.aborted) return mountDictionarySettings(host, {
        ...options, OrderList: DictionaryOrderList, AddButton: SettingsListAddButton, SearchField,
      });
    },
  };
}
