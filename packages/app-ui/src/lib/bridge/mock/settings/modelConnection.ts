import type { ModelConnectionForm } from '../../../appServer/api/config';
import { findModelProvider, providerEnvKey } from '../../../settings/providers';

export function mockRemovedModelEnv(env: Record<string, string>, providerId: string) {
  if (findModelProvider(providerId)?.auth !== 'api')
    throw new Error('未知 API 模型连接');
  const result = { ...env };
  for (const field of ['API_KEY', 'MODEL_NAME', 'BASE_URL', 'WIRE_API', 'MODEL_LIST'] as const)
    delete result[providerEnvKey(providerId, field)];
  if (providerId === 'deepseek') delete result.DEEPSEEK_STANDALONE_WEB_SEARCH;
  return result;
}

/** 模拟宿主保存结果；正式环境变量由 Rust 生成和写入。 */
export function mockSavedModelEnv(env: Record<string, string>, form: ModelConnectionForm) {
  return {
    ...env,
    [providerEnvKey(form.providerId, 'API_KEY')]: form.apiKey,
    [providerEnvKey(form.providerId, 'MODEL_NAME')]: form.modelId,
    [providerEnvKey(form.providerId, 'BASE_URL')]: form.baseUrl,
    [providerEnvKey(form.providerId, 'WIRE_API')]: form.wireApi,
    [providerEnvKey(form.providerId, 'MODEL_LIST')]: JSON.stringify(form.modelInventory),
    ...(form.providerId === 'deepseek' && {
      DEEPSEEK_STANDALONE_WEB_SEARCH: String(form.standaloneWebSearch ?? true),
    }),
  };
}
