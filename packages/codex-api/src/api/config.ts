import type {
  AppServerAppsListParams,
  AppServerAppsListResponse,
  AppServerCommandExecParams,
  AppServerCommandExecResponse,
  AppServerConfigBatchWriteParams,
  AppServerConfigReadParams,
  AppServerConfigReadResponse,
  AppServerConfigRequirementsReadResponse,
  AppServerConfigValueWriteParams,
  AppServerConfigWriteResponse,
  AppServerExperimentalFeatureListParams,
  AppServerExperimentalFeatureListResponse,
  AppServerFeedbackUploadParams,
  AppServerFeedbackUploadResponse,
  AppServerFsCreateDirectoryParams,
  AppServerFsCreateDirectoryResponse,
  AppServerFsReadDirectoryParams,
  AppServerFsReadDirectoryResponse,
  AppServerFsReadFileParams,
  AppServerFsReadFileResponse,
  AppServerFsWriteFileParams,
  AppServerFsWriteFileResponse,
  AppServerFuzzyFileSearchParams,
  AppServerFuzzyFileSearchResponse,
  AppServerListMcpServerStatusParams,
  AppServerListMcpServerStatusResponse,
  AppServerMcpServerOauthLoginParams,
  AppServerMcpServerOauthLoginResponse,
  AppServerMcpServerRefreshResponse,
  AppServerModelListParams,
  AppServerModelListResponse,
  AppServerSkillsConfigWriteParams,
  AppServerSkillsConfigWriteResponse,
  AppServerSkillsListParams,
  AppServerSkillsListResponse,
} from '../protocol';
import type { CodexRpcClient } from '../rpc';

export function createConfigApi(client: CodexRpcClient) {
  return {
    configRead(params: AppServerConfigReadParams) {
      return client.rpc<AppServerConfigReadResponse>('config/read', params);
    },

    configValueWrite(params: AppServerConfigValueWriteParams) {
      return client.rpc<AppServerConfigWriteResponse>('config/value/write', params);
    },

    configBatchWrite(params: AppServerConfigBatchWriteParams) {
      return client.rpc<AppServerConfigWriteResponse>('config/batchWrite', params);
    },

    configRequirementsRead() {
      return client.rpc<AppServerConfigRequirementsReadResponse>('configRequirements/read', {});
    },

    mcpServerStatusList(params: AppServerListMcpServerStatusParams = {}) {
      return client.rpc<AppServerListMcpServerStatusResponse>('mcpServerStatus/list', params);
    },

    mcpServerOauthLogin(name: string) {
      const params: AppServerMcpServerOauthLoginParams = { name };
      return client.rpc<AppServerMcpServerOauthLoginResponse>('mcpServer/oauth/login', params);
    },

    mcpServerReload() {
      return client.rpc<AppServerMcpServerRefreshResponse>('config/mcpServer/reload', {});
    },

    skillsList(params: AppServerSkillsListParams = {}) {
      return client.rpc<AppServerSkillsListResponse>('skills/list', params);
    },

    skillsConfigWrite(selector: { path: string } | { name: string }, enabled: boolean) {
      const params: AppServerSkillsConfigWriteParams = { ...selector, enabled };
      return client.rpc<AppServerSkillsConfigWriteResponse>('skills/config/write', params);
    },

    appsList(params: AppServerAppsListParams = {}) {
      return client.rpc<AppServerAppsListResponse>('app/list', params);
    },

    experimentalFeatureList(params: AppServerExperimentalFeatureListParams = {}) {
      return client.rpc<AppServerExperimentalFeatureListResponse>(
        'experimentalFeature/list',
        params,
      );
    },

    modelList(params: AppServerModelListParams = {}) {
      return client.rpc<AppServerModelListResponse>('model/list', params);
    },

    feedbackUpload(params: AppServerFeedbackUploadParams) {
      return client.rpc<AppServerFeedbackUploadResponse>('feedback/upload', params);
    },

    fuzzyFileSearch(params: AppServerFuzzyFileSearchParams) {
      return client.rpc<AppServerFuzzyFileSearchResponse>('fuzzyFileSearch', params);
    },

    fsCreateDirectory(params: AppServerFsCreateDirectoryParams) {
      return client.rpc<AppServerFsCreateDirectoryResponse>('fs/createDirectory', params);
    },

    fsReadFile(params: AppServerFsReadFileParams) {
      return client.rpc<AppServerFsReadFileResponse>('fs/readFile', params);
    },

    fsReadDirectory(params: AppServerFsReadDirectoryParams) {
      return client.rpc<AppServerFsReadDirectoryResponse>('fs/readDirectory', params);
    },

    fsWriteFile(params: AppServerFsWriteFileParams) {
      return client.rpc<AppServerFsWriteFileResponse>('fs/writeFile', params);
    },

    commandExec(params: AppServerCommandExecParams) {
      return client.rpc<AppServerCommandExecResponse>('command/exec', params);
    },
  };
}

export type ConfigApi = ReturnType<typeof createConfigApi>;
