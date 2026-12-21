import type { ModelServiceTier, ReasoningEffortOption } from '@ririv/codex-api-adapter';
import type { ModelProvider, WireApi } from './providers';
import { providerEnvKey } from './providers';

export type CatalogAdapter = 'openaiCompatible' | 'deepseek' | 'opencodeGo';

export type ReasoningCapability =
  | { type: 'unknown' }
  | { type: 'unsupported' }
  | { type: 'toggle'; offEffort: string }
  | {
      type: 'supported';
      options: ReasoningEffortOption[];
      defaultEffort: string | null;
      inputAliases: Record<string, string>;
    };

export function hasReasoningControls(capability: ReasoningCapability): boolean {
  return capability.type === 'supported' || capability.type === 'toggle';
}

/** 模型目录描述服务能力；控件还必须受实际请求适配器约束，不能显示未接线的档位。 */
export function reasoningCapabilityForWireApi(
  capability: ReasoningCapability,
  wireApi: WireApi,
  providerId: string,
): ReasoningCapability {
  return wireApi === 'messages' && providerId !== 'deepseek' ? { type: 'unsupported' } : capability;
}

/** 只接受目录档位或适配器声明的协议映射；没有设置时才使用服务端默认值。 */
export function resolveReasoningEffort(
  capability: ReasoningCapability,
  configured: string | null,
): string | null {
  if (capability.type === 'toggle') return configured === capability.offEffort ? configured : null;
  if (capability.type !== 'supported') return null;
  if (configured === null) return capability.defaultEffort;
  const value = capability.inputAliases[configured] ?? configured;
  return capability.options.some((option) => option.reasoningEffort === value) ? value : null;
}

export type ProviderCatalogModel = {
  id: string;
  model: string;
  displayName: string;
  description: string;
  reasoning: ReasoningCapability;
  serviceTiers: ModelServiceTier[];
  defaultServiceTier: string | null;
  isDefault: boolean;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  inputModalities: string[] | null;
  outputModalities: string[] | null;
};

export type CatalogRequestSource =
  | { type: 'host' }
  | { type: 'hostRefresh' }
  | { type: 'hostCurrent' }
  | {
      type: 'remote';
      baseUrl: string;
      adapter: CatalogAdapter;
      authentication: { type: 'none' } | { type: 'bearer'; envKey: string };
    };

/** 目录与调用协议独立；认证只传已保存的变量名，不把密钥复制到目录请求中。 */
export function catalogRequestSource(
  provider: ModelProvider,
  env: Record<string, string>,
): Extract<CatalogRequestSource, { type: 'host' | 'remote' }> {
  switch (provider.modelCatalog.type) {
    case 'host':
      return { type: 'host' };
    case 'remote': {
      const envKey = providerEnvKey(provider.id, 'API_KEY');
      return {
        type: 'remote',
        baseUrl:
          provider.modelCatalog.baseUrl ??
          env[providerEnvKey(provider.id, 'BASE_URL')] ??
          provider.defaultBaseUrl,
        adapter: provider.modelCatalog.adapter,
        authentication:
          provider.id === 'custom' && !env[envKey]?.trim()
            ? { type: 'none' }
            : { type: 'bearer', envKey },
      };
    }
    case 'registered':
      throw new Error('静态目录不发起远程请求');
  }
}
