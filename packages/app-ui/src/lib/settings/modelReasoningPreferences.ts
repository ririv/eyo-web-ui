import { MODEL_REASONING_PREFERENCE_STORAGE_KEY } from '$lib/storageKeys';
import type { ReasoningEffort } from '@ririv/codex-api-adapter';

type ModelIdentity = { providerId: string; model: string };

/** 只记录显式选择，不把模型默认值或服务端当前有效值保存成用户偏好。 */
export function createModelReasoningPreferences(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  scope: { source: 'mock' | 'runtime'; codexHome: string; threadId: string | null },
) {
  function key({ providerId, model }: ModelIdentity) {
    const { source, codexHome, threadId } = scope;
    return `${MODEL_REASONING_PREFERENCE_STORAGE_KEY}:${JSON.stringify([source, codexHome, threadId, providerId, model])}`;
  }

  return {
    read(model: ModelIdentity): ReasoningEffort | null {
      return storage.getItem(key(model));
    },
    write(model: ModelIdentity, effort: ReasoningEffort | null) {
      if (effort === null) storage.removeItem(key(model));
      else storage.setItem(key(model), effort);
    },
  };
}
