import type { HookEventName } from '@ririv/codex-api/generated/v2/HookEventName';
import type { BaseClient } from '$lib/appServer/base-client';
import { invalidateMcpServerCatalog } from './mcpServerCatalog.svelte';
import { invalidateSkillsCatalog } from './skillsCatalog.svelte';

export type AgentPluginFeatures = Readonly<{
  hasSkills: boolean;
  hasMcp: boolean;
  hasBackground: boolean;
  hasHooks: boolean;
}>;

export type LocalPluginManifest = Readonly<{
  name: string;
  displayName: string;
  description: string | null;
  version: string | null;
  author: { name: string } | null;
  license: string | null;
}>;

export type AgentPluginContents = Readonly<{
  skills: readonly { name: string; description: string }[];
  unreadableSkills: number;
  mcpServers: readonly string[];
  hookEvents: readonly HookEventName[];
  appExtensions: readonly 'backgroundImage'[];
}>;

export type AgentPluginReview = Readonly<{
  directory: string;
  manifest: LocalPluginManifest;
  fingerprint: string;
  mcp: Record<string, unknown> | null;
  features: AgentPluginFeatures;
}>;

const MARKETPLACE_SUFFIX = '@infinity-local';

/** 这里只编排安装；工具注册、配置和刷新由 Codex 的插件系统持有。 */
export function agentPluginPackages(bridge: Pick<BaseClient, 'rpc'>) {
  return {
    async review(directory: string): Promise<AgentPluginReview> {
      const result = await bridge.rpc<{
        manifest: LocalPluginManifest;
        fingerprint: string;
        mcp: Record<string, unknown> | null;
        features: AgentPluginFeatures;
      }>('ext/pluginPackage/review', { directory });
      return { directory, ...result };
    },
    async install(review: AgentPluginReview) {
      const result = await bridge.rpc('ext/pluginPackage/install', {
        directory: review.directory,
        fingerprint: review.fingerprint,
      });
      invalidateMcpServerCatalog(bridge);
      invalidateSkillsCatalog(bridge);
      return result;
    },
    async inspect(pluginId: string, includeAsset: boolean) {
      return bridge.rpc<{
        manifest: LocalPluginManifest;
        features: AgentPluginFeatures;
        contents: AgentPluginContents;
        background: { mimeType: string; base64: string } | null;
      }>('ext/pluginPackage/inspect', { pluginId, includeAsset });
    },
    async list() {
      const { config } = await bridge.rpc<{
        config: { plugins?: Record<string, { enabled: boolean }> };
      }>('config/read', {});
      return Object.entries(config.plugins ?? {}).flatMap(([id, plugin]) =>
        id.endsWith(MARKETPLACE_SUFFIX) && typeof plugin.enabled === 'boolean'
          ? [{ id, name: id.slice(0, -MARKETPLACE_SUFFIX.length), enabled: plugin.enabled }]
          : [],
      );
    },
    async setEnabled(id: string, enabled: boolean) {
      await bridge.rpc('config/batchWrite', {
        edits: [
          {
            keyPath: `plugins.${JSON.stringify(id)}.enabled`,
            value: enabled,
            mergeStrategy: 'replace',
          },
        ],
        reloadUserConfig: true,
      });
      invalidateSkillsCatalog(bridge);
      await bridge.rpc('config/mcpServer/reload');
      invalidateMcpServerCatalog(bridge);
    },
    async uninstall(id: string) {
      const result = await bridge.rpc('plugin/uninstall', { pluginId: id });
      invalidateMcpServerCatalog(bridge);
      invalidateSkillsCatalog(bridge);
      return result;
    },
  };
}
