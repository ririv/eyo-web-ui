import type { BaseClient } from '../base-client';
import { callMobilePlatform } from '$lib/bridge/mobilePlatformRpc';
import { isMock } from '$lib/bridge/mockMode';
import { transport } from '../runtime/dispatcher';
import { createConfigApi as createCodexConfigApi } from '@ririv/codex-api';
import {
  createCodexModelAdapter,
  type ElicitationContent,
  type ElicitationMetadata,
} from '@ririv/codex-api-adapter';
import type { CatalogRequestSource, ProviderCatalogModel } from '$lib/settings/providerCatalog';
import type { ApiProviderId, WireApi } from '$lib/settings/providers';
import type { ModelInventory } from '$lib/settings/modelInventory';
import {
  readGlobalUserInstructions,
  type UserInstructionsSnapshot,
  writeGlobalUserInstructions,
} from './user-instructions';

export const MODEL_CONNECTION_SAVE_METHOD = 'ext/modelConnection/save';
export const MODEL_CONNECTION_REMOVE_METHOD = 'ext/modelConnection/remove';
export type ModelConnectionForm = {
  providerId: ApiProviderId;
  apiKey: string;
  modelId: string;
  baseUrl: string;
  wireApi: WireApi;
  modelInventory: ModelInventory;
  standaloneWebSearch?: boolean;
};
export type ModelConnectionSaveResult =
  | { type: 'saved'; env: Record<string, string> }
  | { type: 'environmentFailed' }
  | { type: 'definitionFailed' };

export type ModelConnectionRemoveResult =
  | { type: 'removed'; env: Record<string, string> }
  | { type: 'defaultProvider' }
  | { type: 'definitionFailed' }
  | { type: 'environmentFailed' };

export type ProviderModelCatalog = {
  providerId: string;
  models: ProviderCatalogModel[];
};

type ProviderModelCatalogResponse = {
  providerId: string;
  models: ProviderCatalogModel[];
};

export type DirectoryEntry = {
  fileName: string;
  isDirectory: boolean;
  isFile: boolean;
};

export type DirectoryListing = {
  /** 实际读到的目录。请求省略 path 时由执行环境决定，所以必须由服务端回传。 */
  path: string;
  /** 上级目录；位于文件系统根部时为 null。 */
  parent: string | null;
  entries: DirectoryEntry[];
};

type PluginAuthorizationTarget = { type: 'connector' } | { type: 'mcp'; loginId?: string };

export function createConfigApi(client: BaseClient) {
  const codex = createCodexConfigApi(client);
  const models = createCodexModelAdapter(codex);

  return {
    ...codex,

    modelConfigurationRead: (...args: Parameters<typeof models.configRead>) =>
      models.configRead(...args),
    modelConfigurationWrite: (...args: Parameters<typeof models.configBatchWrite>) =>
      models.configBatchWrite(...args),

    loadUserEnv() {
      return transport.loadUserEnv();
    },

    saveModelConnection(form: ModelConnectionForm) {
      return client.rpc<ModelConnectionSaveResult>(MODEL_CONNECTION_SAVE_METHOD, form);
    },

    removeModelConnection(providerId: ApiProviderId) {
      return client.rpc<ModelConnectionRemoveResult>(MODEL_CONNECTION_REMOVE_METHOD, { providerId });
    },

    userInstructionsRead() {
      return readGlobalUserInstructions(codex, client.getCodexHome());
    },

    userInstructionsWrite(current: UserInstructionsSnapshot, text: string) {
      return writeGlobalUserInstructions(codex, client.getCodexHome(), current, text);
    },

    async providerModelCatalog(
      providerId: string,
      source: CatalogRequestSource,
    ): Promise<ProviderModelCatalog> {
      const response = await client.rpc<ProviderModelCatalogResponse>('ext/modelCatalog/list', {
        providerId,
        source,
        includeHidden: false,
      });
      if (response.providerId !== providerId) {
        throw new Error(`模型目录提供商不匹配：请求 ${providerId}，收到 ${response.providerId}`);
      }
      return {
        providerId: response.providerId,
        models: response.models,
      };
    },

    openExternalUrl(url: string) {
      return callMobilePlatform(client, 'openBrowser', { url });
    },

    openAuthorizationUrl(url: string, loginId?: string) {
      return callMobilePlatform(client, 'openAuthorizationUrl', { url, loginId });
    },

    async openPluginAuthorizationWindow(url: string, target: PluginAuthorizationTarget): Promise<'closed' | 'external'> {
      const loginId = target.type === 'mcp' ? target.loginId : undefined;
      // 只向实际持有 Safari 面板的 iOS 桥等待关闭；远程宿主 OS 不是此页面的能力。
      if (!isMock && window.codexBridge?.platform === 'ios') {
        const reply = await callMobilePlatform(client, 'openAuthorizationUrl', { url, loginId, waitForClose: true });
        if (!reply || typeof reply !== 'object' || !('type' in reply) || reply.type !== 'closed') {
          throw new Error('授权窗口没有返回关闭状态');
        }
        return 'closed';
      }
      if (target.type === 'mcp') await callMobilePlatform(client, 'openAuthorizationUrl', { url, loginId });
      else await callMobilePlatform(client, 'openBrowser', { url });
      return 'external';
    },

    supportsSystemDirectoryPicker() {
      return transport.supportsSystemDirectoryPicker();
    },

    pickDirectory() {
      return transport.pickDirectory();
    },

    /**
     * 在指定执行环境下列目录。
     *
     * 协议里的 `fs/readDirectory` 只解析本机环境，无法为 SSH 或 Termux 环境提供目录选择，
     * 所以这里走 应用自有的 `ext/fs/readDirectory`，把界面已经选好的执行环境带过去。
     *
     * `environmentId` 传 null 表示本机；`path` 省略表示由该环境决定起始目录。
     */
    readDirectory(environmentId: string | null, path?: string): Promise<DirectoryListing> {
      return client.rpc<DirectoryListing>('ext/fs/readDirectory', {
        environmentId,
        path: path ?? null,
      });
    },

    respondUserInput(
      threadId: string,
      id: string,
      responseJson: string,
      resolution: 'answered' | 'cancelled',
    ) {
      transport.respondUserInput(threadId, id, responseJson, resolution);
    },

    resolveElicitation(
      threadId: string,
      requestId: string,
      decision: 'accept' | 'decline' | 'cancel',
      content?: ElicitationContent,
      meta?: ElicitationMetadata,
    ) {
      transport.resolveElicitation(threadId, requestId, decision, content, meta);
    },

    mockExperimentalMethod(value: unknown) {
      return client.rpc('mock/experimentalMethod', { value });
    },
  };
}

export type ConfigApi = ReturnType<typeof createConfigApi>;
