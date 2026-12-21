import { afterEach, expect, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { ProviderCatalogModel } from '$lib/settings/providerCatalog';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import { createSessionState } from '$lib/stores/sessionState';
import type { SessionSnapshot } from '$lib/types';
import type { ModelConnectionForm, ModelConnectionSaveResult } from '$lib/appServer/api/config';
import { mockSavedModelEnv } from '$lib/bridge/mock/settings/modelConnection';
import { settings } from '$lib/stores/settings.svelte';
import type { ComposerModelSnapshot, OpenAiCredentialStatus } from '$lib/settings/chatAccess';
import ModelSelector from './ModelSelector.svelte';

export const model: ProviderCatalogModel = {
  id: 'gpt-5.2',
  model: 'gpt-5.2',
  displayName: 'GPT-5.2',
  description: '',
  reasoning: {
    type: 'supported',
    options: ['low', 'medium', 'high'].map((reasoningEffort) => ({
      reasoningEffort,
      description: '',
    })),
    defaultEffort: 'medium',
    inputAliases: {},
  },
  serviceTiers: [],
  defaultServiceTier: null,
  isDefault: true,
  contextWindow: null,
  maxOutputTokens: null,
  inputModalities: null,
  outputModalities: null,
};

export const deepseekModel: ProviderCatalogModel = {
  ...model,
  id: 'fresh-ds',
  model: 'fresh-ds',
  displayName: 'DeepSeek Flash',
  isDefault: false,
  reasoning: {
    type: 'supported',
    options: ['none', 'low', 'high', 'max'].map((reasoningEffort) => ({
      reasoningEffort,
      description: '',
    })),
    defaultEffort: 'high',
    inputAliases: { medium: 'high' },
  },
};

let component: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  settings.discardProviderSettings();
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

export function render(
  options: {
    model?: ProviderCatalogModel;
    effort?: string | null;
    providerId?: string;
    wireApi?: string;
    wide?: boolean;
    serviceTier?: string | null;
    active?: boolean;
    running?: boolean;
    providerEnv?: Record<string, string>;
    catalogs?: Record<string, ProviderCatalogModel[] | Promise<ProviderCatalogModel[]>>;
    credentials?: OpenAiCredentialStatus | Promise<OpenAiCredentialStatus>;
  } = {},
) {
  if (options.wide) {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media === '(min-width: 768px)',
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  }
  const selectedModel = options.model ?? model;
  const providerId = options.providerId ?? 'openai';
  const session = new SvelteMap([
    [
      'current',
      { threadId: options.active === false ? null : 'thread-a', streamedText: '', running: true },
    ],
  ]);
  const configuration = {
    modelProvider: providerId,
    model: selectedModel.model,
    reasoningEffort: options.effort === undefined ? 'medium' : options.effort,
    serviceTier: options.serviceTier ?? null,
  };
  let env: Record<string, string> =
    providerId === 'deepseek'
      ? { DEEPSEEK_API_KEY: 'mock-key', DEEPSEEK_WIRE_API: options.wireApi ?? 'responses' }
      : {};
  env = { ...env, ...options.providerEnv };
  let state: SessionSnapshot = {
    'thread-a': {
      ...createSessionState({
        threadId: 'thread-a', title: '', lastModified: '', parentThreadId: null,
        agentNickname: null, agentRole: null, canAcceptDirectInput: true,
      }),
      agentTurnRunning: options.running ?? false,
    },
  };
  const bridge = {
    getCodexHome: () => '/mock',
    subscribe: () => () => {},
    attachToAppServer: vi.fn(async () => {}),
    modelConfigurationRead: vi.fn(async () => configuration),
    modelConfigurationWrite: vi.fn(async () => {}),
    getSessionSnapshot: () => state,
    replaceState: (next: SessionSnapshot) => { state = next; },
    selectThreadModelConfiguration: vi.fn(
      async (params: Parameters<BridgeClient['selectThreadModelConfiguration']>[0]) => params,
    ),
    userInstructionsRead: vi.fn(async () => ({ source: 'none', text: '' })),
    loadUserEnv: vi.fn(async () => ({ ...env })),
    openAiCredentialStatus: vi.fn(async (): Promise<OpenAiCredentialStatus> =>
      options.credentials ?? { type: 'chatgpt', email: 'mock@example.com', planType: 'plus' },
    ),
    saveModelConnection: vi.fn(
      async (form: ModelConnectionForm): Promise<ModelConnectionSaveResult> => {
        env = mockSavedModelEnv(env, form);
        return { type: 'saved', env };
      },
    ),
    threadModelContext: vi.fn(async (threadId: string) => ({
      ...configuration,
      reasoningEffort: threadId === 'thread-b' ? 'high' : configuration.reasoningEffort,
    })),
    providerModelCatalog: vi.fn(async (requested: string) => ({
      providerId: requested,
      models: await (options.catalogs?.[requested] ??
        (requested === providerId ? [selectedModel] : [])),
    })),
  };
  const onModelSnapshot = vi.fn<(snapshot: ComposerModelSnapshot) => void>();
  const mountSelector = () => mount(ModelSelector, {
    target: document.body,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      onModelSnapshot,
      get threadId() {
        return session.get('current')!.threadId;
      },
    },
  });
  component = mountSelector();
  return {
    bridge, session, onModelSnapshot,
    async remount() {
      await unmount(component!);
      component = mountSelector();
      flushSync();
    },
  };
}

export function trigger() {
  const button = document.querySelector<HTMLButtonElement>('button[aria-busy]');
  if (!button) throw new Error('模型按钮未挂载');
  return button;
}

export async function settled() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
}

export async function loaded(modelName = 'GPT-5.2') {
  await vi.waitFor(() => {
    flushSync();
    expect(trigger().getAttribute('aria-busy')).toBe('false');
    expect(trigger().getAttribute('aria-label')).toContain(modelName);
  });
}

export function openModelMenu() {
  if (trigger().getAttribute('aria-expanded') !== 'true') trigger().click();
  flushSync();
}

export async function selectModel(name: string) {
  openModelMenu();
  const option = [...document.querySelectorAll<HTMLButtonElement>('fieldset button')].find((b) =>
    b.textContent?.includes(name),
  );
  expect(option).toBeDefined();
  option!.click();
  await settled();
}
