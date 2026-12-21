import { getContext, onMount } from 'svelte';
import { get } from 'svelte/store';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import {
  AGENT_PLUGIN_BACKGROUND_CONTEXT,
  type AgentPluginBackground,
} from '$lib/plugins/agentPluginBackground';
import {
  agentPluginPackages,
  type AgentPluginContents,
  type AgentPluginFeatures,
  type AgentPluginReview,
  type LocalPluginManifest,
} from '$lib/plugins/agentPluginPackages';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { marketplacePluginName, marketplacePluginRef, pluginMarketplace } from '$lib/plugins/pluginMarketplace';
import * as m from '$lib/paraglide/messages.js';

type Operation =
  | { type: 'idle' | 'busy' }
  | { type: 'review' | 'installing' | 'closing'; candidate: AgentPluginReview };

export type InstalledPluginRow = Awaited<ReturnType<ReturnType<typeof agentPluginPackages>['list']>>[number] & {
  classification:
    | { type: 'known'; manifest: LocalPluginManifest; features: AgentPluginFeatures; contents: AgentPluginContents }
    | { type: 'error'; message: string };
};

type InstalledPackages =
  | { type: 'loading' }
  | { type: 'ready'; entries: InstalledPluginRow[] }
  | { type: 'failed'; message: string };

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

/** 管理从目录导入的插件；列表布局由插件包页统一持有。 */
export function createInstalledPluginPackages() {
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const packages = agentPluginPackages(bridge);
  const marketplace = pluginMarketplace(bridge);
  const background = getContext<AgentPluginBackground>(AGENT_PLUGIN_BACKGROUND_CONTEXT);
  let catalog = $state<InstalledPackages>({ type: 'loading' });
  let operation = $state<Operation>({ type: 'idle' });
  let failure = $state('');

  async function refresh() {
    try {
      const [rows, market] = await Promise.all([packages.list(), marketplace.installed()]);
      const local = rows.map(async (row): Promise<InstalledPluginRow> => {
        try {
          const { manifest, features, contents } = await packages.inspect(row.id, false);
          return { ...row, name: manifest.displayName, classification: { type: 'known', manifest, features, contents } };
        } catch (error) {
          return { ...row, classification: { type: 'error', message: errorMessage(error) } };
        }
      });
      const external = market.marketplaces.flatMap((source) => source.plugins.filter((plugin) => plugin.installed)
        .map(async (plugin): Promise<InstalledPluginRow> => {
          const name = marketplacePluginName(plugin);
          const row = { id: plugin.id, name, enabled: plugin.enabled };
          try {
            const detail = await marketplace.read(marketplacePluginRef(source, plugin.name));
            return {
              ...row,
              classification: {
                type: 'known',
                manifest: {
                  name: plugin.name, displayName: name, description: detail.description,
                  version: detail.summary.localVersion ?? detail.summary.version,
                  author: plugin.interface?.developerName ? { name: plugin.interface.developerName } : null,
                  license: null,
                },
                features: {
                  hasSkills: detail.skills.length > 0, hasMcp: detail.mcpServers.length > 0,
                  hasHooks: detail.hooks.length > 0, hasBackground: false,
                },
                contents: {
                  skills: detail.skills, mcpServers: detail.mcpServers,
                  hookEvents: Array.from(new Set(detail.hooks.map(({ eventName }) => eventName))),
                  unreadableSkills: 0, appExtensions: [],
                },
              },
            };
          } catch (error) {
            return { ...row, classification: { type: 'error', message: errorMessage(error) } };
          }
        }));
      catalog = {
        type: 'ready',
        entries: [...new Map((await Promise.all([...local, ...external])).map((entry) => [entry.id, entry])).values()],
      };
    } catch (error) {
      catalog = { type: 'failed', message: errorMessage(error) };
    }
  }
  onMount(() => { void refresh(); });

  async function refreshAfterChange() {
    await Promise.all([refresh(), background.refresh()]).catch((error) => {
      failure = errorMessage(error);
    });
  }

  async function chooseDirectory() {
    if (operation.type !== 'idle') return;
    operation = { type: 'busy' };
    failure = '';
    try {
      const directory = await bridge.pickDirectory();
      operation = directory
        ? { type: 'review', candidate: await packages.review(directory) }
        : { type: 'idle' };
    } catch (error) {
      operation = { type: 'idle' };
      failure = errorMessage(error);
    }
  }

  async function install() {
    if (operation.type !== 'review') return;
    const { candidate } = operation;
    operation = { type: 'installing', candidate };
    failure = '';
    try {
      await packages.install(candidate);
    } catch (error) {
      operation = { type: 'review', candidate };
      failure = errorMessage(error);
      return;
    }
    await refreshAfterChange();
    operation = { type: 'closing', candidate };
  }

  async function change(action: () => Promise<unknown>, updateCatalog: boolean) {
    if (operation.type !== 'idle') return;
    operation = { type: 'busy' };
    failure = '';
    try {
      await action();
    } catch (error) {
      failure = errorMessage(error);
    } finally {
      if (updateCatalog) await refreshAfterChange();
      operation = { type: 'idle' };
    }
  }

  return {
    get catalog() { return catalog; },
    get operation() { return operation; },
    get failure() { return failure; },
    background,
    chooseDirectory,
    install,
    cancelReview() {
      if (operation.type === 'review') {
        operation = { type: 'closing', candidate: operation.candidate };
        failure = '';
      }
    },
    finishClose() {
      if (operation.type === 'closing') operation = { type: 'idle' };
    },
    setEnabled(id: string, enabled: boolean) {
      return change(() => packages.setEnabled(id, enabled), true);
    },
    toggleBackground(id: string) {
      return change(async () => {
        const selected = get(background);
        if (selected.type === 'image' && selected.id === id) background.clear();
        else await background.select(id);
      }, false);
    },
    confirmUninstall(plugin: InstalledPluginRow) {
      dialogStore.confirm({
        title: m.plugins_package_uninstall(),
        message: m.plugins_package_uninstall_confirm({ name: plugin.name }),
        intent: 'danger',
        onConfirm: () => { void change(() => packages.uninstall(plugin.id), true); },
      });
    },
  };
}

export type InstalledPluginPackages = ReturnType<typeof createInstalledPluginPackages>;
