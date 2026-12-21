import type {
  AppServerConfigBatchWriteParams,
  AppServerConfigReadParams,
  AppServerConfigReadResponse,
  AppServerConfigWriteResponse,
  AppServerModel,
  AppServerModelListParams,
  AppServerModelListResponse,
} from '@ririv/codex-api';

export const STANDARD_SERVICE_TIER = 'default';

export type ReasoningEffort = string;

export type ReasoningEffortOption = {
  reasoningEffort: ReasoningEffort;
  description: string;
};

export type ModelServiceTier = {
  id: string;
  name: string;
  description: string;
};

/** 界面实际消费的模型目录信息，不暴露 app-server 的传输对象。 */
export type ModelDescriptor = {
  id: string;
  model: string;
  displayName: string;
  description: string;
  modelSpecialty: string | null;
  supportedReasoningEfforts: ReasoningEffortOption[];
  defaultReasoningEffort: ReasoningEffort;
  serviceTiers: ModelServiceTier[];
  defaultServiceTier: string | null;
  isDefault: boolean;
};

export type ModelCatalogQuery = {
  cursor?: string | null;
  limit?: number | null;
  includeHidden?: boolean | null;
};

export type ModelCatalogPage = {
  models: ModelDescriptor[];
  nextCursor: string | null;
};

export type ModelConfiguration = {
  modelProvider: string | null;
  model: string | null;
  reasoningEffort: ReasoningEffort | null;
  serviceTier: string | null;
};

/**
 * 模型配置修改使用和类型表达，界面不能拼接 Codex 配置路径。
 * 新增配置能力时必须在适配器中显式完成协议映射。
 */
export type ModelConfigurationEdit =
  | { type: 'selectProvider'; modelProvider: string }
  | { type: 'selectModel'; model: string }
  | { type: 'setReasoningEffort'; reasoningEffort: ReasoningEffort | null }
  | { type: 'setServiceTier'; serviceTier: string | null };

type CodexModelProtocol = {
  modelList(params?: AppServerModelListParams): Promise<AppServerModelListResponse>;
  configRead(params: AppServerConfigReadParams): Promise<AppServerConfigReadResponse>;
  configBatchWrite(params: AppServerConfigBatchWriteParams): Promise<AppServerConfigWriteResponse>;
};

/** 把 Codex 模型协议收敛成面向界面的稳定能力。 */
export function createCodexModelAdapter(protocol: CodexModelProtocol) {
  return {
    async modelList(query: ModelCatalogQuery = {}): Promise<ModelCatalogPage> {
      const response = await protocol.modelList(query);
      return {
        models: response.data.map(modelDescriptorFromProtocol),
        nextCursor: response.nextCursor,
      };
    },

    async configRead(): Promise<ModelConfiguration> {
      const response = await protocol.configRead({ includeLayers: false });
      return {
        modelProvider: response.config.model_provider,
        model: response.config.model,
        reasoningEffort: response.config.model_reasoning_effort,
        serviceTier: response.config.service_tier,
      };
    },

    async configBatchWrite(edits: ModelConfigurationEdit[]): Promise<void> {
      await protocol.configBatchWrite({
        edits: edits.map(toProtocolConfigEdit),
        reloadUserConfig: true,
      });
    },
  };
}

export function modelDescriptorFromProtocol(model: AppServerModel): ModelDescriptor {
  return {
    id: model.id,
    model: model.model,
    displayName: model.displayName,
    description: model.description,
    modelSpecialty: model.modelSpecialty,
    supportedReasoningEfforts: model.supportedReasoningEfforts.map((option) => ({
      reasoningEffort: option.reasoningEffort,
      description: option.description,
    })),
    defaultReasoningEffort: model.defaultReasoningEffort,
    serviceTiers: model.serviceTiers.map((tier) => ({
      id: tier.id,
      name: tier.name,
      description: tier.description,
    })),
    defaultServiceTier: model.defaultServiceTier,
    isDefault: model.isDefault,
  };
}

function toProtocolConfigEdit(
  edit: ModelConfigurationEdit,
): AppServerConfigBatchWriteParams['edits'][number] {
  switch (edit.type) {
    case 'selectProvider':
      return { keyPath: 'model_provider', value: edit.modelProvider, mergeStrategy: 'replace' };
    case 'selectModel':
      return { keyPath: 'model', value: edit.model, mergeStrategy: 'replace' };
    case 'setReasoningEffort':
      return {
        keyPath: 'model_reasoning_effort',
        value: edit.reasoningEffort,
        mergeStrategy: 'replace',
      };
    case 'setServiceTier':
      return { keyPath: 'service_tier', value: edit.serviceTier, mergeStrategy: 'replace' };
  }
}
