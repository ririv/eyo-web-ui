import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import { providerCatalogsFor } from './providerModelCatalogs';
import type { OpenAiCredentialCheck, OpenAiCredentialStatus } from './chatAccess';

type CredentialReader = Pick<BridgeClient, 'openAiCredentialStatus' | 'providerModelCatalog'>;

function catalogIdentityChanged(before: OpenAiCredentialCheck, after: OpenAiCredentialStatus) {
  if (before.type === 'checking' || before.type === 'failed') return false;
  if (before.type !== after.type) return true;
  return before.type === 'chatgpt' && after.type === 'chatgpt' &&
    (before.email !== after.email || before.planType !== after.planType);
}

function createOpenAiCredentials(bridge: CredentialReader) {
  const catalogs = providerCatalogsFor(bridge);
  let status = $state.raw<OpenAiCredentialCheck>({ type: 'checking' });
  let pending: Promise<void> | null = null;
  let generation = 0;
  let requested = false;

  function refresh() {
    if (pending) return pending;
    requested = true;
    if (status.type === 'failed') status = { type: 'checking' };
    const request = generation;
    pending = bridge.openAiCredentialStatus().then(
      (result) => {
        if (request !== generation) return;
        if (catalogIdentityChanged(status, result)) catalogs.invalidateOpenAiCatalog();
        status = result;
      },
      (error) => {
        if (request !== generation) return;
        catalogs.invalidateOpenAiCatalog();
        console.error('读取 OpenAI 凭据失败', safeErrorKind(error));
        status = { type: 'failed' };
      },
    ).finally(() => {
      if (request === generation) pending = null;
    });
    return pending;
  }

  return {
    get status() {
      return status;
    },
    ensureLoaded() {
      if (status.type === 'checking') return refresh();
    },
    refresh,
    invalidate() {
      if (!requested) return;
      // 账号已变化，旧请求即使稍后返回也不能覆盖新凭据。
      generation += 1;
      pending = null;
      // 宿主不会返回 API Key 身份；即便认证方式相同，明确的账号变更也不能沿用旧目录。
      catalogs.invalidateOpenAiCatalog();
      status = { type: 'checking' };
      void refresh();
    },
  };
}

const accounts = new WeakMap<object, ReturnType<typeof createOpenAiCredentials>>();

export function openAiCredentialsFor(bridge: CredentialReader) {
  let account = accounts.get(bridge);
  if (!account) {
    account = createOpenAiCredentials(bridge);
    accounts.set(bridge, account);
  }
  return account;
}

export function invalidateOpenAiCredentials(bridge: object) {
  // 没有界面读取过账号时，下一次读取直接查询宿主。
  accounts.get(bridge)?.invalidate();
}
