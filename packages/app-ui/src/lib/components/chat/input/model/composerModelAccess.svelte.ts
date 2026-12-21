import * as m from '$lib/paraglide/messages.js';
import type { BridgeClient } from '$lib/appServer';
import { appView } from '$lib/stores/appState.svelte';
import { CHATGPT_PROVIDER_ENABLED } from '$lib/settings/providerAvailability';
import { openAiCredentialsFor } from '$lib/settings/openAiCredentials.svelte';
import {
  composerAccess,
  needsOpenAiCredentialCheck,
  type ComposerModelSnapshot,
  type ModelCredentialNotice,
} from '$lib/settings/chatAccess';

/** 管理当前会话的模型可用性与凭据提示。 */
export function createComposerModelAccess(
  bridge: BridgeClient,
  getThreadId: () => string | null,
) {
  let modelSnapshot = $state.raw<ComposerModelSnapshot | null>(null);
  const credentials = openAiCredentialsFor(bridge);
  const currentModel = $derived(modelSnapshot?.threadId === getThreadId() ? modelSnapshot : null);
  const checkOpenAi = $derived(needsOpenAiCredentialCheck(currentModel));
  const readCredentialStatus = $derived(checkOpenAi || CHATGPT_PROVIDER_ENABLED);
  const credentialCheck = $derived(readCredentialStatus ? credentials.status : { type: 'checking' as const });
  const access = $derived(composerAccess(currentModel, credentialCheck));

  $effect(() => {
    if (readCredentialStatus) void credentials.ensureLoaded();
  });

  function onModelSnapshot(snapshot: ComposerModelSnapshot) {
    modelSnapshot = snapshot;
  }

  function openOpenAiConnection() {
    if (CHATGPT_PROVIDER_ENABLED) appView.openModelProvider('openai');
    else appView.selectSettingsPage('models');
  }

  const settingsAction = {
    get label() {
      return m.chat_model_open_settings();
    },
    run: openOpenAiConnection,
  };

  const connectionNotice = $derived.by((): ModelCredentialNotice | null => {
    switch (credentialCheck.type) {
      case 'required':
        if (getThreadId() === null) return null;
        return {
          type: 'accountRequired',
          label: m.chat_model_openai_auth_required(),
          action: settingsAction,
        };
      case 'failed':
        return {
          type: 'authCheckFailed',
          label: m.chat_model_openai_auth_failed(),
          action: { label: m.model_selector_reload(), run: () => { void credentials.refresh(); } },
        };
      case 'apiKey':
        return {
          type: 'apiKey',
          label: m.settings_codex_account_api_key(),
          action: settingsAction,
        };
      case 'chatgpt':
      case 'checking':
        return null;
    }
  });
  const accessNotice = $derived(
    (getThreadId() === null && access === 'accountRequired'
      ? {
          label: m.chat_model_select_connected(),
          action: {
            label: m.chat_model_open_settings(),
            run: () => appView.selectSettingsPage('models'),
          },
        }
      : null) ??
    ((connectionNotice?.type === 'accountRequired' && access === 'accountRequired') ||
    (connectionNotice?.type === 'authCheckFailed' && access === 'authCheckFailed')
      ? connectionNotice
      : null) ??
      (access === 'checking' && checkOpenAi
        ? { label: m.chat_model_openai_auth_checking(), action: null }
        : null),
  );

  return {
    onModelSnapshot,
    get canSend() {
      return access === 'available';
    },
    get rejectsImages() {
      return currentModel?.type === 'ready' &&
        currentModel.inputModalities?.includes('image') === false;
    },
    get connectionNotice() {
      return connectionNotice;
    },
    get accessNotice() {
      return accessNotice;
    },
  };
}
