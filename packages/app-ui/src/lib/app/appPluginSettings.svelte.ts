import { deleteAppPluginImage, type AppPluginConfigurationValue, UiSlot, type UiListSlotEntryReference } from "@ririv/app-plugin-runtime";
import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
import { dialogStore } from "$lib/stores/dialogStore.svelte";
import { safeErrorKind } from "@ririv/shared-kit";
import * as m from "$lib/paraglide/messages.js";
import { getLocale } from "$lib/paraglide/runtime.js";
import { createConfigurationItem, getPluginServiceLabel, type AppPluginListItem } from "$lib/plugins/appPluginList";
import { isMock } from '$lib/bridge/mockMode';
import { MOCK_CONFIGURABLE_PLUGIN_ID, mockConfigurablePluginRequirements } from '$lib/components/debug/mockConfigurableAppPlugin';
import type { VisualLayerOrderGroup, VisualLayerSlot } from "$lib/plugins/visualLayerOrder";
import type { AppRuntime } from './appRuntime.svelte';
import type { AppStartup } from './appStartup.svelte';
import { dictionaryManifest } from '@ririv/plugin-dictionary/manifest';

/** 把插件运行状态投影成管理页面的数据与操作。 */
export function createAppPluginSettings(runtime: AppRuntime, startup: AppStartup) {
  const { applicationPlugins, pluginRuntime } = runtime;
  const pluginRevision = $derived(startup.pluginRevision);
  const pluginStartup = $derived(runtime.pluginStartup);

  let appPluginItems = $derived.by<AppPluginListItem[]>(() => {
    void pluginRevision;
    return applicationPlugins
      .list()
      .map(({ manifest, configuration, state, activation, requirements, requiredBy }) => {
        return {
          id: manifest.id,
          version: manifest.version,
          name: manifest.name[getLocale()],
          description: manifest.description[getLocale()],
          author: manifest.author,
          icon: manifest.icon,
          capabilities: manifest.capabilities,
          providedServices: (manifest.provides ?? []).map(getPluginServiceLabel),
          requirements: isMock && manifest.id === MOCK_CONFIGURABLE_PLUGIN_ID
            ? mockConfigurablePluginRequirements()
            : requirements.map(({ service, providerName }) => ({
                id: service, label: getPluginServiceLabel(service), providerName: providerName[getLocale()],
              })),
          requiredBy: requiredBy.map((name) => name[getLocale()]),
          activation,
          configuration: (manifest.configuration?.fields ?? []).map((field) =>
            createConfigurationItem(
              field,
              configuration[field.key],
              getLocale() === 'zh' ? 'zh' : 'en',
            ),
          ),
          state,
          ...(manifest.id === dictionaryManifest.id && runtime.dictionarySettings
            ? { settingsView: runtime.dictionarySettings } : {}),
        };
      });
  });
  let applicationPluginsAvailable = $derived.by(() => {
    void pluginRevision;
    const state = applicationPlugins.getState();
    return (
      pluginStartup.type === 'ready' && state.type === 'ready' && state.operation.type === 'idle'
    );
  });

  const visualLayerSlots: readonly VisualLayerSlot[] = [
    UiSlot.ShellBackground,
    UiSlot.MainContentBackground,
  ];
  let visualLayerOrderGroups = $derived.by<VisualLayerOrderGroup[]>(() => {
    void pluginRevision;
    if (pluginStartup.type !== 'ready') return [];
    const pluginNames = new Map(
      applicationPlugins
        .list()
        .map((plugin) => [plugin.runtimeId, plugin.manifest.name[getLocale()]]),
    );
    return visualLayerSlots
      .map((name) => ({
        name,
        entries: pluginRuntime.uiSlots.listEntries(name).map(({ reference }) => ({
          reference,
          pluginName: pluginNames.has(reference.pluginId)
            ? pluginNames.get(reference.pluginId)!
            : reference.pluginId,
        })),
      }))
      .filter((group) => group.entries.length > 0);
  });

  function moveVisualLayer(
    name: VisualLayerSlot,
    entry: UiListSlotEntryReference,
    toIndex: number,
  ): void {
    pluginRuntime.uiSlots.moveListEntry({ name, entry, toIndex });
  }
  async function toggleAppPlugin(pluginId: string, enabled: boolean): Promise<void> {
    if (pluginStartup.type !== 'ready') {
      sharedMessageStore.error(m.app_plugins_unavailable());
      return;
    }
    const replacements = enabled ? applicationPlugins.replacementsFor(pluginId) : [];
    if (replacements.length > 0) {
      const locale = getLocale();
      const next = applicationPlugins.list().find(({ manifest }) => manifest.id === pluginId);
      if (!next) throw new Error(`应用插件不存在：${pluginId}`);
      dialogStore.confirm({
        title: m.plugins_replace_provider_title(),
        message: m.plugins_replace_provider_message({
          current: new Intl.ListFormat(locale).format(replacements.map((item) => item.name[locale])),
          next: next.manifest.name[locale],
        }),
        confirmText: m.plugins_replace_provider_confirm(),
        onConfirm: () => void apply(replacements.map(({ id }) => id)),
      });
      return;
    }
    await apply([]);

    async function apply(confirmed: readonly string[]) {
      try {
        await applicationPlugins.setEnabled(pluginId, enabled, confirmed);
      } catch (error) {
        console.error(`切换应用插件失败：${pluginId}`, safeErrorKind(error));
        sharedMessageStore.error(m.plugins_toggle_app_plugin_failed());
      }
    }
  }

  async function configureAppPlugin(
    pluginId: string,
    key: string,
    value: AppPluginConfigurationValue,
  ): Promise<boolean> {
    if (pluginStartup.type !== 'ready') {
      sharedMessageStore.error(m.app_plugins_unavailable());
      return false;
    }
    const entry = applicationPlugins.list().find((plugin) => plugin.manifest.id === pluginId);
    if (!entry) throw new Error(`应用插件不存在：${pluginId}`);
    const previous = entry.configuration;
    let saved = false;
    try {
      await applicationPlugins.configure(pluginId, key, value);
      saved = true;
    } catch (error) {
      console.error(`配置应用插件失败：${pluginId}`, safeErrorKind(error));
      sharedMessageStore.error(m.plugins_configure_app_plugin_failed());
    } finally {
      // 先保存新引用，再释放被替换的图片，配置失败时保留原资源。
      const oldValue = previous[key];
      if (
        saved &&
        typeof oldValue === 'object' &&
        oldValue.type === 'local' &&
        (typeof value !== 'object' || value.type !== 'local' || value.assetId !== oldValue.assetId)
      ) {
        void deleteAppPluginImage(oldValue.assetId).catch((error) =>
          console.error('删除旧插件图片失败', safeErrorKind(error)),
        );
      }
    }
    return saved;
  }

  return {
    get items() { return appPluginItems; },
    get visualLayerOrderGroups() { return visualLayerOrderGroups; },
    get available() { return applicationPluginsAvailable; },
    toggleAppPlugin, configureAppPlugin, moveVisualLayer,
  };
}
