import type { AccountIdentity } from '@ririv/codex-api-adapter';

export type ComposerModelSnapshot = { threadId: string | null } & (
  | { type: 'loading' }
  | { type: 'unavailable' }
  | { type: 'ready'; providerId: string; inputModalities?: string[] }
);

export type OpenAiCredentialStatus =
  | Extract<AccountIdentity, { type: 'chatgpt' | 'apiKey' }>
  | { type: 'required' };
export type OpenAiCredentialCheck =
  | { type: 'checking' }
  | { type: 'failed' }
  | OpenAiCredentialStatus;

export function hasOpenAiCredentials(status: OpenAiCredentialCheck): boolean {
  return status.type === 'chatgpt' || status.type === 'apiKey';
}

export type ModelCredentialNotice = {
  type: 'accountRequired' | 'authCheckFailed' | 'apiKey';
  label: string;
  action: { label: string; run: () => void };
};

export type ComposerAccess =
  | 'checking'
  | 'modelUnavailable'
  | 'authCheckFailed'
  | 'available'
  | 'accountRequired';

export function needsOpenAiCredentialCheck(model: ComposerModelSnapshot | null): boolean {
  return model?.type === 'ready' && model.providerId === 'openai';
}

export function composerAccess(
  model: ComposerModelSnapshot | null,
  credentials: OpenAiCredentialCheck,
): ComposerAccess {
  if (!model || model.type === 'loading') return 'checking';
  if (model.type === 'unavailable') return 'modelUnavailable';
  if (!needsOpenAiCredentialCheck(model)) return 'available';
  switch (credentials.type) {
    case 'checking':
      return 'checking';
    case 'failed':
      return 'authCheckFailed';
    case 'required':
      return 'accountRequired';
    case 'chatgpt':
    case 'apiKey':
      return 'available';
  }
}
