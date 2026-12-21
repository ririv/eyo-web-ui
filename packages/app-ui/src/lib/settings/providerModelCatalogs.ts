import { SvelteMap } from 'svelte/reactivity';
import type { EnabledFeatures } from '../developmentFeatures';
import type { ProviderModelCatalog } from '../appServer/api/config';
import {
  isModelProviderConfigurable,
  isModelWireApiAvailable,
  configuredModelWireApi,
  findModelProvider,
  MODEL_PROVIDERS,
  type ModelProvider,
} from './providers';
import {
  catalogRequestSource,
  type CatalogRequestSource,
  type ProviderCatalogModel,
} from './providerCatalog';

type ProviderModelCatalogClient = {
  providerModelCatalog(
    providerId: string,
    source: CatalogRequestSource,
  ): Promise<ProviderModelCatalog>;
};

export type CatalogTarget = { provider: ModelProvider } & (
  | { type: 'host'; source: Extract<CatalogRequestSource, { type: 'host' }> }
  | {
      type: 'remote';
      source: Extract<CatalogRequestSource, { type: 'remote' }>;
      /** 只在内存中比较认证是否变化，不写入请求参数、缓存键或日志。 */
      credential: string;
    }
);

export type CatalogState =
  | { type: 'loading' }
  | { type: 'retrying' }
  | { type: 'ready'; models: ProviderCatalogModel[] }
  | { type: 'refreshing'; models: ProviderCatalogModel[] }
  | { type: 'refreshFailed'; models: ProviderCatalogModel[] }
  | { type: 'error' };

type CatalogIntent = 'reuse' | 'refresh' | 'online' | 'hostCurrent';
type PendingState = Extract<CatalogState, { type: 'loading' | 'retrying' | 'refreshing' }>;
type SettledState = Exclude<CatalogState, PendingState>;
type CatalogEntry = { target: CatalogTarget } & (
  | { type: 'pending'; intent: CatalogIntent; state: PendingState }
  | { type: 'settled'; state: SettledState }
);

export function providerCatalogTarget(
  provider: ModelProvider,
  env: Record<string, string>,
  features?: EnabledFeatures,
): CatalogTarget | null {
  if (
    provider.modelCatalog.type === 'registered' ||
    !isModelProviderConfigurable(provider, features) ||
    !isModelWireApiAvailable(configuredModelWireApi(provider, env), features)
  )
    return null;

  const source = catalogRequestSource(provider, env);
  if (source.type === 'host') return { type: 'host', source, provider };
  const credential =
    source.authentication.type === 'bearer' ? (env[source.authentication.envKey] ?? '') : '';
  const configured =
    provider.id === 'custom' ? Boolean(source.baseUrl.trim()) : Boolean(credential.trim());
  return configured ? { type: 'remote', source, provider, credential } : null;
}

export function providerCatalogTargets(env: Record<string, string>) {
  return MODEL_PROVIDERS.flatMap((provider) => {
    const target = providerCatalogTarget(provider, env);
    return target ? [target] : [];
  });
}

export function openAiCatalogTarget(): Extract<CatalogTarget, { type: 'host' }> {
  const provider = findModelProvider('openai');
  const target = provider && providerCatalogTarget(provider, {});
  if (!target || target.type !== 'host') throw new Error('ChatGPT 设置缺少内置模型目录');
  return target;
}

function sameSource(a: CatalogTarget, b: CatalogTarget) {
  if (a.type === 'host') return b.type === 'host';
  return (
    b.type === 'remote' &&
    a.source.baseUrl === b.source.baseUrl &&
    a.source.adapter === b.source.adapter &&
    a.credential === b.credential
  );
}

function createProviderCatalogs(client: ProviderModelCatalogClient) {
  const entries = new SvelteMap<string, CatalogEntry>();

  function read(target: CatalogTarget): CatalogState | undefined {
    const entry = entries.get(target.provider.id);
    if (entry && sameSource(entry.target, target)) return entry.state;
  }

  async function request(target: CatalogTarget, intent: CatalogIntent) {
    const id = target.provider.id;
    const state = read(target);
    const pendingRequest = entries.get(id);
    if (intent === 'hostCurrent') {
      // 不必唤醒无人用的目录。手动刷新产生的通知由同一个请求的应答消费。
      if (!state || (pendingRequest?.type === 'pending' && pendingRequest.intent === 'online')) return;
    } else if (state && (intent === 'reuse' || (intent === 'refresh' && pendingRequest?.type === 'pending'))) {
      return;
    }

    // 账号或连接变化会先失效对应条目；同一来源的显式刷新保留已确认的目录。
    const previous = state && 'models' in state ? state.models : null;
    // 首次加载可以等待目录；出错后重试不能隐藏已经展示的配置项。
    const loading: PendingState = previous
      ? { type: 'refreshing', models: previous }
      : { type: state?.type === 'error' ? 'retrying' : 'loading' };
    const pending = { type: 'pending', target, state: loading, intent } as const;
    entries.set(id, pending);
    let next: SettledState;
    try {
      const source = intent === 'online' ? { type: 'hostRefresh' } as const
        : intent === 'hostCurrent' ? { type: 'hostCurrent' } as const : target.source;
      const { models } = await client.providerModelCatalog(id, source);
      next = { type: 'ready', models };
    } catch {
      next = previous ? { type: 'refreshFailed', models: previous } : { type: 'error' };
    }
    // 地址或密钥已换时，迟到的旧响应不能覆盖新连接。
    if (entries.get(id) === pending) entries.set(id, { type: 'settled', target, state: next });
  }

  function invalidateOpenAiCatalog() {
    // 删除在途条目的引用，上一账号迟到的响应也无法写回。
    entries.delete('openai');
  }

  return {
    read,
    request: (target: CatalogTarget, intent: 'reuse' | 'refresh') => request(target, intent),
    refreshOpenAiAccount: () => request(openAiCatalogTarget(), 'online'),
    readUpdatedOpenAiAccount: () => request(openAiCatalogTarget(), 'hostCurrent'),
    invalidateOpenAiCatalog,
  };
}

const catalogsByBridge = new WeakMap<
  object,
  ReturnType<typeof createProviderCatalogs>
>();

export function readUpdatedOpenAiCatalog(bridge: object) {
  return catalogsByBridge.get(bridge)?.readUpdatedOpenAiAccount();
}

/** 设置与聊天共用同一宿主连接的目录；不跨宿主复用，不持久化。 */
export function providerCatalogsFor(client: ProviderModelCatalogClient) {
  let catalogs = catalogsByBridge.get(client);
  if (!catalogs) {
    catalogs = createProviderCatalogs(client);
    catalogsByBridge.set(client, catalogs);
  }
  return catalogs;
}
