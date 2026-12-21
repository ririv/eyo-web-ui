// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, readable, writable } from 'svelte/store';
import type { ConversationPermissionMode } from '@ririv/codex-api-adapter';
import {
  $createParagraphNode, $createTextNode, $getRoot, $getSelection, $isRangeSelection, $nodesOfType,
  createEditor, getNearestEditorFromDOMNode, LineBreakNode,
} from 'lexical';
import InputArea from './InputArea.svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import type { QueueManagementComposerMethods } from '../conversation/conversationQueue.svelte';
import type { AppServerTurn } from '@ririv/codex-api';
import type {
  ConversationGenerationFailure,
  ConversationSendFailure,
} from '../conversation/conversationSubmission.svelte';
import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from '$lib/executionProviders/executionEnvironmentService';
import { composerDocument, readComposerDraft, writeComposerDraft } from './composer/editor/composerDrafts';
import * as m from '$lib/paraglide/messages.js';
import { appView } from '$lib/stores/appState.svelte';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';

vi.mock('$lib/plugins/pluginRuntimeContext', () => ({
  useAppPluginRuntimeContext: () => ({ runtime: {}, getInfrastructureState: () => 'starting' }),
}));

function saveDraft(threadId: string, text: string) {
  const editor = createEditor();
  editor.update(() => {
    $getRoot().append($createParagraphNode().append($createTextNode(text)));
  }, { discrete: true });
  writeComposerDraft(composerDocument(threadId, null), editor.getEditorState().toJSON());
}

it('桌面方向键与原生附件栏回填当前会话输入，不发送并可还原草稿', async () => {
  const threadId = 'input-recall-shortcuts';
  const host = document.body.appendChild(document.createElement('div'));
  const send = vi.fn(async () => true);
  const postMessage = vi.fn();
  const originalBridge = window.codexBridge;
  window.codexBridge = { ...originalBridge, composerAccessory: { postMessage } };
  let methods!: QueueManagementComposerMethods;
  const turn = (id: string, text: string): AppServerTurn => ({
    id, itemsView: 'full', error: null, status: 'completed', startedAt: null,
    completedAt: null, durationMs: null, clientTurnId: null, rootTurnId: null,
    items: [{
      id: `item-${id}`, type: 'userMessage', clientId: null,
      content: [
        { type: 'text', text, text_elements: [] },
        { type: 'localImage', path: '/tmp/old.png' },
      ],
    }],
  });
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      getPlatformOs: () => 'web',
      getSessionSnapshot: () => null,
      threadModelContext: async () => ({ modelProvider: 'custom', model: 'mock-model' }),
      openAiCredentialStatus: async () => ({ type: 'required' }),
      loadUserEnv: async () => ({}),
      skillsList: async () => ({ data: [] }),
    }]]),
    props: {
      threadId,
      sentTurns: [turn('1', '第一条'), turn('2', '第二条\r\n第二行'), turn('3', '')],
      onsend: send,
      onRef: (value) => { methods = value; },
    },
  });
  try {
    flushSync();
    const box = host.querySelector<HTMLElement>('[contenteditable]')!;
    box.focus();
    const key = (key: string, init?: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      flushSync(() => box.dispatchEvent(event));
      return event.defaultPrevented;
    };
    const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    methods.setValue(' ');
    await settle();
    expect(key('ArrowUp', { isComposing: true })).toBe(false);
    expect(methods.getValue()).toBe(' ');
    expect(key('ArrowUp')).toBe(true);
    expect(methods.getValue()).toBe('第二条\n第二行');
    expect(key('ArrowUp')).toBe(true);
    expect(methods.getValue()).toBe('第一条');
    expect(key('ArrowDown')).toBe(true);
    expect(key('ArrowDown')).toBe(true);
    await settle();
    expect(methods.getValue()).toBe(' ');
    expect(send).not.toHaveBeenCalled();

    methods.setValue('手机草稿');
    await settle();
    const tapHistory = (direction: 'previous' | 'next') => flushSync(() => {
      window.dispatchEvent(new CustomEvent('web-ui:composer-history', { detail: direction }));
    });
    tapHistory('previous');
    expect(methods.getValue()).toBe('第二条\n第二行');
    tapHistory('previous');
    expect(methods.getValue()).toBe('第一条');
    expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'history', canGoPrevious: false, canGoNext: true,
    }));
    tapHistory('next');
    tapHistory('next');
    await settle();
    expect(methods.getValue()).toBe('手机草稿');
    expect(send).not.toHaveBeenCalled();
    box.blur();
    await settle();
    expect(postMessage).toHaveBeenLastCalledWith({ kind: 'hidden' });
    tapHistory('previous');
    expect(methods.getValue()).toBe('手机草稿');
    box.focus();
    methods.setValue(' ');
    await settle();

    expect(key('ArrowUp')).toBe(true);
    methods.setValue('改过的草稿');
    await settle();
    key('ArrowUp');
    expect(methods.getValue()).toBe('改过的草稿');

    methods.setValue('');
    await settle();
    expect(key('ArrowUp')).toBe(true);
    key('Enter');
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ text: '第二条\n第二行', input: [expect.objectContaining({ type: 'text' })] }),
      expect.anything(),
    );
    await vi.waitFor(() => expect(methods.getValue()).toBe(''));
  } finally {
    await unmount(component);
    window.codexBridge = originalBridge;
    host.remove();
  }
});

it('iOS 的文件附件不进入编辑器，切到远端禁止发送，切回本机可单独发送', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const local = fromStore(writable(true));
  const originalBridge = window.codexBridge;
  const path = '/private/tmp/import/会议纪要.pdf';
  const picker = vi.fn().mockResolvedValue({ type: 'picked', attachments: [{ type: 'file', name: '会议纪要.pdf', path }] });
  window.codexBridge = { platform: 'ios' };
  const send = vi.fn(async () => true);
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      getPlatformOs: () => 'ios',
      rpc: picker,
      getSessionSnapshot: () => null,
      usesLocalExecutionEnvironment: () => local.current,
      threadModelContext: async () => ({ modelProvider: 'custom', model: 'mock-model' }),
      openAiCredentialStatus: async () => ({ type: 'required' }),
      loadUserEnv: async () => ({}),
      skillsList: async () => ({ data: [] }),
    }]]),
    props: { threadId: 'ios-document-picker', onsend: send },
  });
  try {
    flushSync();
    const button = (title: string) => host.querySelector<HTMLButtonElement>(`button[title="${title}"]`)!;
    button(m.input_more_actions()).click();
    const file = await vi.waitFor(() => {
      const entry = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === m.input_add_file());
      expect(entry).toBeDefined();
      return entry!;
    });
    file.click();
    await vi.waitFor(() => expect(button(m.input_send()).disabled).toBe(false));
    expect(picker).toHaveBeenCalledExactlyOnceWith('i-platform/pickComposerAttachments', { source: 'file' });
    const content = host.querySelector<HTMLElement>('[data-composer-content]')!;
    const attachmentRow = content.querySelector('[data-composer-accessories] > div')!;
    expect(content.classList.contains('pt-1.5')).toBe(true);
    expect(attachmentRow.classList.contains('pt-0.5')).toBe(true);
    expect(attachmentRow.classList.contains('pb-2')).toBe(false);
    expect(host.querySelector('[contenteditable]')!.textContent).toBe('');
    local.current = false;
    flushSync();
    expect(button(m.input_send()).disabled).toBe(true);
    expect(host.textContent).toContain(m.input_file_local_only());
    local.current = true;
    flushSync();
    button(m.input_send()).click();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ input: [{ type: 'text', text: expect.stringContaining(path) }] }),
      expect.objectContaining({ delivery: 'queue' }),
    );
    await vi.waitFor(() => expect(host.textContent).not.toContain('会议纪要.pdf'));
  } finally {
    await unmount(component);
    window.codexBridge = originalBridge;
    host.remove();
  }
});

it('读取模型失败只换模型按钮图标，原因与重试留在菜单内', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      getPlatformOs: () => 'web',
      getSessionSnapshot: () => null,
      threadModelContext: vi.fn().mockRejectedValue(new Error('Read failed')),
      openAiCredentialStatus: vi.fn().mockResolvedValue({ type: 'required' }),
      loadUserEnv: vi.fn().mockResolvedValue({}),
      skillsList: vi.fn().mockResolvedValue({ data: [] }),
    }]]),
    props: { threadId: 'model-read-failed', permissionMode: 'requestApproval' },
  });
  try {
    const label = `${m.model_selector_title()}：${m.model_selector_unavailable()}`;
    const trigger = await vi.waitFor(() => {
      const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
      expect(button?.querySelector('svg.lucide-circle-alert')).not.toBeNull();
      expect(button?.disabled).toBe(false);
      return button!;
    });
    expect(host.textContent).not.toContain(m.model_selector_unavailable());
    expect(trigger.textContent?.trim()).toBe('');
    trigger.click();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(m.model_selector_unavailable());
      expect([...document.querySelectorAll('button')].some(
        (button) => button.textContent?.trim() === m.model_selector_reload(),
      )).toBe(true);
    });
  } finally {
    await unmount(component);
    host.remove();
  }
});

const failureModes = ['ordinary', 'history-edit', 'queue-edit', 'interrupt', 'continue'] as const;
it.each(failureModes)('聊天失败放在输入表面之外的提示区：%s', async (mode) => {
  const host = document.body.appendChild(document.createElement('div'));
  const retry = vi.fn(async () => {});
  const generationFailure: ConversationGenerationFailure | null = mode === 'interrupt'
    ? { type: 'interrupt', turnId: 'turn-1', message: m.chat_interrupt_still_running(), retry }
    : mode === 'continue'
      ? { type: 'continue', turnId: 'turn-1', message: m.chat_continue_failed(), retry }
      : null;
  const sendFailure: ConversationSendFailure | null = generationFailure ? null : {
    type: 'draft',
    message: mode === 'queue-edit' ? m.chat_queue_edit_failed() : m.chat_send_failed(),
    delivery: 'queue',
  };
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      getPlatformOs: () => 'web',
      getSessionSnapshot: () => null,
      threadModelContext: async () => ({ modelProvider: 'deepseek', model: 'mock-deepseek' }),
      openAiCredentialStatus: async () => ({ type: 'required' as const }),
      loadUserEnv: async () => ({}),
      skillsList: async () => ({ data: [] }),
    }]]),
    props: {
      threadId: 'send-feedback-layout',
      permissionMode: 'requestApproval',
      historyMessageEditMode: mode === 'history-edit' ? {
        type: 'editing', threadId: 'send-feedback-layout', beforeTurnId: 'turn-1',
        previousDraft: '', originalContent: '原消息',
      } : { type: 'idle' },
      queueManagementMode: mode === 'queue-edit' ? {
        type: 'managing', threadId: 'send-feedback-layout', queuedSubmissionId: 'queued-1',
        previousDraft: '', retainedInput: [],
      } : { type: 'idle' },
      sendFailure,
      generationFailure,
    },
  });
  try {
    flushSync();
    const surface = host.querySelector('[data-composer-surface]')!;
    const notices = host.querySelector('[data-composer-notices]')!;
    const feedback = notices.querySelector('[role="alert"]')!;
    expect(feedback.textContent).toContain((generationFailure ?? sendFailure)?.message);
    expect(surface.querySelector('[role="alert"]')).toBeNull();
    expect(notices.compareDocumentPosition(surface) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (generationFailure) {
      notices.querySelector('button')?.click();
      expect(retry).toHaveBeenCalledOnce();
    }
  } finally {
    await unmount(component);
    host.remove();
  }
});
const mockPage = vi.hoisted(() => ({ active: false }));
vi.mock('$lib/bridge/mockMode', () => ({ get isMock() { return mockPage.active; } }));

it.each([
  { label: '队列为空时可经确认切换', queuedConversationTurns: [] },
  {
    label: '队列有消息时保持锁定',
    queuedConversationTurns: [{
      id: 'queued-turn',
      input: [{ type: 'text' as const, text: '下一条消息' }],
      clientUserMessageId: 'queued-message',
    }],
  },
])('会话运行中，$label', async ({ queuedConversationTurns }) => {
  const hostMode = writable<ConversationPermissionMode>('requestApproval');
  const effectiveMode = fromStore(hostMode);
  const setThreadPermissionMode = vi.fn(async (_threadId: string, mode: ConversationPermissionMode) => {
    hostMode.set(mode);
  });
  const confirm = vi.spyOn(dialogStore, 'confirm').mockImplementation(() => {});
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      getPlatformOs: () => 'web',
      getSessionSnapshot: () => null,
      threadModelContext: async () => ({ modelProvider: 'deepseek', model: 'mock-deepseek' }),
      openAiCredentialStatus: async () => ({ type: 'required' as const }),
      loadUserEnv: async () => ({}),
      skillsList: async () => ({ data: [] }),
      setThreadPermissionMode,
    }]]),
    props: {
      threadId: 'running-thread',
      get permissionMode() { return effectiveMode.current; },
      isRunning: true,
      queuedConversationTurns,
      onsend: vi.fn(),
    },
  });
  try {
    flushSync();
    const permission = host.querySelector<HTMLButtonElement>(`button[title="${m.input_permission_title()}"]`)!;
    expect(permission.querySelector('svg.lucide-hand')).not.toBeNull();
    const model = host.querySelector(`button[aria-label^="${m.model_selector_title()}"]`);
    expect(model).not.toBeNull();
    expect(permission.previousElementSibling?.contains(model)).toBe(true);
    permission.click();
    flushSync();
    const menu = document.body.querySelector<HTMLElement>('[role="radiogroup"]');
    const options = [...(menu?.querySelectorAll<HTMLButtonElement>('button[role="radio"]') ?? [])];
    expect(options).toHaveLength(2);
    expect(options.find((button) => button.textContent?.includes(m.input_permission_request()))
      ?.querySelector('svg.lucide-hand')).not.toBeNull();
    const fullAccess = options.find((button) => button.textContent?.includes(m.input_permission_full_access()))!;
    fullAccess.click();
    expect(setThreadPermissionMode).not.toHaveBeenCalled();
    if (queuedConversationTurns.length > 0) {
      expect(options.every((button) => button.disabled)).toBe(true);
      expect(menu?.textContent).toContain(m.input_permission_queue());
      expect(confirm).not.toHaveBeenCalled();
    } else {
      expect(options.every((button) => !button.disabled)).toBe(true);
      expect(confirm).toHaveBeenCalledOnce();
      confirm.mock.calls[0]![0].onConfirm();
      expect(setThreadPermissionMode).toHaveBeenCalledExactlyOnceWith('running-thread', 'fullAccess');
      flushSync();
      expect(permission.querySelector('svg.lucide-shield-alert')).not.toBeNull();
      hostMode.set('requestApproval');
      flushSync();
      expect(permission.querySelector('svg.lucide-hand')).not.toBeNull();
    }
  } finally {
    confirm.mockRestore();
    await unmount(component);
    host.remove();
  }
});

it('内置 OpenAI 缺少凭据时保留输入和草稿，点击与回车都不发送', async () => {
  saveDraft('missing-auth', '保留这份草稿');
  const send = vi.fn();
  const openSettings = vi.spyOn(appView, 'openModelProvider').mockImplementation(() => {});
  const openAiCredentialStatus = vi.fn(async () => ({ type: 'required' as const }));
  const modelConfigurationRead = vi.fn(async () => ({ modelProvider: 'deepseek' }));
  const bridge = {
    getPlatformOs: () => 'web',
    getSessionSnapshot: () => null,
    modelConfigurationRead,
    threadModelContext: async () => ({ modelProvider: 'openai', model: 'mock-openai' }),
    loadUserEnv: async () => ({}),
    skillsList: async () => ({ data: [] }),
    openAiCredentialStatus,
  };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      threadId: 'missing-auth',
      onsend: send,
    },
  });
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelector('[role="status"]')?.textContent).toBe(m.chat_model_openai_auth_required());
    });
    const textbox = host.querySelector<HTMLElement>('[contenteditable]')!;
    const sendButton = host.querySelector<HTMLButtonElement>(`button[title="${m.input_send()}"]`)!;
    expect(sendButton.disabled).toBe(true);
    expect(sendButton.classList.contains('opacity-50')).toBe(true);
    sendButton.click();
    textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(send).not.toHaveBeenCalled();
    expect(textbox.textContent).toContain('保留这份草稿');
    expect(openAiCredentialStatus).toHaveBeenCalledOnce();
    expect(modelConfigurationRead).not.toHaveBeenCalled();

    const modelButton = [...host.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label')?.startsWith(m.model_selector_title()),
    )!;
    expect(modelButton.querySelector('svg.lucide-circle-alert')).not.toBeNull();
    expect(modelButton.title).toBe(m.chat_model_openai_auth_required());
    expect(modelButton.disabled).toBe(false);
    modelButton.click();
    await vi.waitFor(() => {
      flushSync();
      const picker = document.body.querySelector('[role="dialog"]');
      expect(picker?.textContent).toContain(m.model_selector_empty());
      expect(picker?.textContent).not.toContain('ChatGPT');
      expect(picker?.textContent).not.toContain('mock-openai');
    });
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === m.chat_model_open_settings())!
      .click();
    expect(openSettings).toHaveBeenCalledWith('openai');
  } finally {
    openSettings.mockRestore();
    await unmount(component);
    host.remove();
  }
});

it('ChatGPT 已登录时仍可发送，模型分组不重复显示登录状态', async () => {
  saveDraft('signed-in', '草稿');
  const bridge = {
    getPlatformOs: () => 'web',
    getSessionSnapshot: () => null,
    threadModelContext: async () => ({ modelProvider: 'openai', model: 'mock-openai' }),
    loadUserEnv: async () => ({}),
    skillsList: async () => ({ data: [] }),
    openAiCredentialStatus: async () => ({ type: 'chatgpt', email: 'mock@example.com', planType: 'plus' }),
  };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      threadId: 'signed-in',
      onsend: vi.fn(),
    },
  });
  try {
    await vi.waitFor(() => {
      flushSync();
      const sendButton = host.querySelector<HTMLButtonElement>(`button[title="${m.input_send()}"]`);
      expect(sendButton?.disabled).toBe(false);
      expect(sendButton?.classList.contains('opacity-100')).toBe(true);
    });
    [...host.querySelectorAll('button')]
      .find((button) => button.getAttribute('aria-label')?.startsWith(m.model_selector_title()))!
      .click();
    await vi.waitFor(() => {
      flushSync();
      const picker = document.body.querySelector('[role="dialog"]');
      expect(picker?.textContent).toContain('ChatGPT');
      expect(picker?.textContent).not.toContain(m.settings_codex_account_authorized());
      expect(picker?.textContent).not.toContain(m.chat_model_go_to_settings());
    });
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('草稿输入与清空在发送和继续之间切换时复用主按钮和轮廓', async () => {
  const bridge = {
    getPlatformOs: () => 'web',
    getSessionSnapshot: () => null,
    threadModelContext: async () => ({ modelProvider: 'openai', model: 'mock-openai' }),
    loadUserEnv: async () => ({}),
    skillsList: async () => ({ data: [] }),
    openAiCredentialStatus: async () => ({ type: 'chatgpt', email: 'mock@example.com', planType: 'plus' }),
  };
  const host = document.body.appendChild(document.createElement('div'));
  let methods: QueueManagementComposerMethods | undefined;
  const onContinue = vi.fn();
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      threadId: 'composer-action-morph',
      canContinue: true,
      onContinue,
      onRef: (value) => { methods = value; },
    },
  });
  const buttonFor = (title: string) => host.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
  try {
    await vi.waitFor(() => expect(buttonFor(m.chat_continue_generation())?.disabled).toBe(false));
    const button = buttonFor(m.chat_continue_generation())!;
    const outline = button.querySelector('svg path');
    expect(outline).not.toBeNull();

    methods!.setValue('预览');
    await vi.waitFor(() => expect(buttonFor(m.input_send())).toBe(button));
    expect(button.querySelector('svg path')).toBe(outline);

    methods!.setValue('');
    await vi.waitFor(() => expect(buttonFor(m.chat_continue_generation())).toBe(button));
    expect(button.querySelector('svg path')).toBe(outline);
    button.click();
    expect(onContinue).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it.each(['detached', 'reopened', 'edited', 'failed'] as const)(
  '首条消息先切走首页再确认：%s',
  async (scenario) => {
    using _platform = vi.spyOn(appPlatform, 'os', 'get').mockReturnValue('android');
    const pending = Promise.withResolvers<boolean>();
    const send = vi.fn(() => pending.promise);
    const bridge = {
      getPlatformOs: () => 'android',
      skillsList: async () => ({ data: [] }),
      getSessionSnapshot: () => null,
      modelConfigurationRead: async () => ({ modelProvider: 'custom', model: null }),
      openAiCredentialStatus: async () => ({ type: 'required' }),
      loadUserEnv: async () => ({}),
      modelList: async () => ({ data: [] }),
      listConnectedExecutionProviders: () => [],
      selectedExecutionEnvironment: () => null,
    };
    const projectId = `first-message-${scenario}`;
    const key = composerDocument(null, projectId);
    const host = document.createElement('div');
    document.body.append(host);
    let methods: QueueManagementComposerMethods;
    const mountLandingComposer = () =>
      mount(InputArea, {
        target: host,
        context: new Map<symbol, unknown>([
          [BRIDGE_CONTEXT_KEY, bridge],
          [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, { profileSnapshot: readable([]) }],
        ]),
        props: {
          newSessionIntent: { type: 'project', projectId },
          onsend: send,
          onRef: (value) => { methods = value; },
        },
      });
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
    };
    mockPage.active = scenario === 'reopened';
    let component: ReturnType<typeof mountLandingComposer> | undefined = mountLandingComposer();
    try {
      flushSync();
      const permission = host.querySelector<HTMLButtonElement>(`button[title="${m.input_permission_title()}"]`)!;
      expect(permission.querySelector('svg.lucide-hand')).not.toBeNull();
      expect(permission.getAttribute('aria-label')).toBe(m.input_permission_control({ setting: m.input_permission_request() }));
      permission.click();
      flushSync();
      const menu = document.body.querySelector('[role="radiogroup"]');
      expect(menu?.querySelectorAll('button[role="radio"]')).toHaveLength(2);
      expect(menu?.querySelector('button[role="radio"][aria-checked="true"]')?.textContent)
        .toContain(m.input_permission_request());
      permission.click();
      flushSync();
      methods!.setValue('首条消息');
      await settle();
      const button = Array.from(host.querySelectorAll('button')).find(
        (item) => item.title === m.input_send(),
      )!;
      button.click();
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ text: '首条消息' }),
        expect.objectContaining({ newThreadPermissionMode: 'requestApproval' }),
      );
      await unmount(component);
      component = undefined;
      if (scenario === 'reopened' || scenario === 'edited') {
        component = mountLandingComposer();
        await settle();
        expect(methods!.getValue()).toBe('首条消息');
        if (scenario === 'edited') {
          methods!.setValue('新的草稿');
          await settle();
        }
      }
      pending.resolve(scenario !== 'failed');
      await settle();
      const kept = scenario === 'failed' || scenario === 'edited';
      expect(Boolean(readComposerDraft(key))).toBe(kept);
      if (!component) {
        component = mountLandingComposer();
        await settle();
      }
      expect(methods!.getValue()).toBe(
        scenario === 'edited' ? '新的草稿' : scenario === 'failed' ? '首条消息' : '',
      );
    } finally {
      if (component) await unmount(component);
      mockPage.active = false;
      host.remove();
    }
  },
);

it.each([
  { touch: false, accepted: true, edited: true, leaveEditor: false },
  { touch: false, accepted: true, edited: false, leaveEditor: false },
  { touch: false, accepted: true, edited: false, leaveEditor: true },
  { touch: true, accepted: true, edited: false, leaveEditor: false },
  { touch: true, accepted: false, edited: false, leaveEditor: false },
  { touch: true, accepted: true, edited: true, leaveEditor: false },
  { touch: true, accepted: true, edited: false, leaveEditor: true },
])(
  '触摸=$touch，发送成功=$accepted，新输入=$edited，已离开=$leaveEditor',
  async ({ touch, accepted, edited, leaveEditor }) => {
    const pending = Promise.withResolvers<boolean>();
    const send = vi.fn(() => pending.promise);
    let methods: QueueManagementComposerMethods;
    const bridge = {
      getPlatformOs: () => 'web',
      skillsList: async () => ({ data: [] }),
      getSessionSnapshot: () => null,
      threadModelContext: async () => ({ modelProvider: 'custom', model: 'mock-model' }),
      openAiCredentialStatus: async () => ({ type: 'required' }),
      loadUserEnv: async () => ({}),
      modelList: async () => ({ data: [] }),
    };
    const host = document.createElement('div');
    document.body.append(host);
    const component = mount(InputArea, {
      target: host,
      context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
      props: {
        threadId: `thread-${touch}-${accepted}-${edited}-${leaveEditor}`,
        onsend: send,
        onRef: (value) => {
          methods = value;
        },
      },
    });
    const realMatchMedia = window.matchMedia.bind(window);
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      const result = realMatchMedia(query);
      return query === '(pointer: coarse)' ? { ...result, matches: touch } : result;
    });
    try {
      flushSync();
      methods!.setValue('第一条');
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
      const textbox = host.querySelector<HTMLElement>('[contenteditable]')!;
      textbox.focus();
      textbox.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      expect(send).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(textbox);
      if (edited) methods!.setValue('新草稿');
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (leaveEditor) textbox.blur();
      pending.resolve(accepted);
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
      expect(methods!.getValue()).toBe(edited ? '新草稿' : accepted ? '' : '第一条');
      expect(document.activeElement === textbox).toBe(
        !leaveEditor && !(touch && accepted && !edited),
      );
    } finally {
      media.mockRestore();
      await unmount(component);
      host.remove();
    }
  },
);

it.each(['send', 'queue', 'steer'] as const)(
  '按下 %s 不抢走输入框焦点，点击仍可提交',
  async (action) => {
    const threadId = `focus-${action}`;
    saveDraft(threadId, '一条消息');
    const pending = Promise.withResolvers<boolean>();
    const send = vi.fn(() => pending.promise);
    const bridge = {
      getPlatformOs: () => 'android',
      skillsList: async () => ({ data: [] }),
      getSessionSnapshot: () => null,
      threadModelContext: async () => ({ modelProvider: 'custom', model: 'mock-model' }),
      openAiCredentialStatus: async () => ({ type: 'required' }),
      loadUserEnv: async () => ({}),
      modelList: async () => ({ data: [] }),
    };
    const host = document.createElement('div');
    document.body.append(host);
    const component = mount(InputArea, {
      target: host,
      context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
      props: {
        threadId,
        isRunning: action !== 'send',
        onsend: send,
      },
    });
    try {
      flushSync();
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();

      const title =
        action === 'send'
          ? m.input_send()
          : action === 'queue'
            ? m.input_queue_message()
            : m.input_steer_message();
      const button = Array.from(host.querySelectorAll('button')).find(
        (item) => item.title === title,
      )!;
      const textbox = host.querySelector<HTMLElement>('[contenteditable]')!;
      const press = () => new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
      expect(button.dispatchEvent(press())).toBe(true);

      textbox.focus();
      expect(button.dispatchEvent(press())).toBe(false);
      button.click();

      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ text: '一条消息' }),
        expect.objectContaining({ mode: 'chat', delivery: action === 'steer' ? 'steer' : 'queue' }),
      );
      pending.resolve(true);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(document.activeElement).toBe(textbox);
    } finally {
      await unmount(component);
      host.remove();
    }
  },
);

it.each([
  { platform: 'android', data: '\r\n', lines: 1, paragraphs: 1 },
  { platform: 'ios', data: '\n\n', lines: 0, paragraphs: 3 },
])('$platform 主输入栏保留软键盘换行，发送与引用不受影响', async ({ platform, data, lines, paragraphs }) => {
  const send = vi.fn(async () => false);
  let methods: QueueManagementComposerMethods;
  const bridge = {
    getPlatformOs: () => platform,
    skillsList: async () => ({ data: [] }),
    getSessionSnapshot: () => null,
    threadModelContext: async () => ({ modelProvider: 'custom', model: 'mock-model' }),
    openAiCredentialStatus: async () => ({ type: 'required' }),
    loadUserEnv: async () => ({}),
    modelList: async () => ({ data: [] }),
  };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      threadId: `${platform}-composer-quote`,
      onsend: send,
      onRef: (value) => { methods = value; },
    },
  });
  try {
    flushSync();
    methods!.setValue('已有草稿');
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    const textbox = host.querySelector<HTMLElement>('[contenteditable]')!;
    expect(textbox.getAttribute('enterkeyhint')).toBe('send');

    const lineBreak = new InputEvent('beforeinput', {
      inputType: 'insertText', data, bubbles: true, cancelable: true,
    });
    textbox.dispatchEvent(lineBreak);
    expect(lineBreak.defaultPrevented).toBe(true);
    expect(textbox.children).toHaveLength(paragraphs);
    const editor = getNearestEditorFromDOMNode(textbox)!;
    expect(editor.getEditorState().read(() => $nodesOfType(LineBreakNode).length)).toBe(lines);
    expect(send).not.toHaveBeenCalled();

    if (platform === 'ios') {
      // 搜狗双 LF 紧接自动退格；删掉一个段落后，落字仍在第二行。
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(textbox.children).toHaveLength(2);
      expect(editor.getEditorState().read(() => {
        const selection = $getSelection();
        return $isRangeSelection(selection) && selection.isCollapsed()
          && selection.anchor.getNode().is($getRoot().getLastChild())
          && selection.anchor.offset === 0;
      })).toBe(true);
    } else {
      expect(methods!.getValue()).toBe('已有草稿\n');
    }

    methods!.setValue('已有草稿');
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    methods!.appendQuote('第一行\n第二行');
    flushSync();
    expect(textbox.querySelector('blockquote.composer-quote')?.textContent).toBe('第一行第二行');
    expect(methods!.getValue()).toBe('已有草稿\n\n> 第一行\n> 第二行\n\n');
    expect(send).not.toHaveBeenCalled();

    textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ text: '已有草稿\n\n> 第一行\n> 第二行\n\n' }),
      expect.objectContaining({ mode: 'chat', delivery: 'queue' }),
    );
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('只预览正在编辑的公式，结束输入或追加引用后收起，发送保留源码', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const send = vi.fn(async () => true);
  let methods!: QueueManagementComposerMethods;
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      getPlatformOs: () => 'web', getSessionSnapshot: () => null,
      threadModelContext: async () => ({ modelProvider: 'custom', model: 'mock-model' }),
      openAiCredentialStatus: async () => ({ type: 'required' }),
      loadUserEnv: async () => ({}), skillsList: async () => ({ data: [] }),
    }]]),
    props: { threadId: 'math-draft', onsend: send, onRef: (value) => { methods = value; } },
  });
  try {
    flushSync();
    const editor = host.querySelector<HTMLElement>('[contenteditable]')!;
    editor.focus();
    methods.setValue('解释 $x^2');
    await vi.waitFor(() => expect(host.querySelectorAll('[data-composer-formula-preview] .katex')).toHaveLength(1));
    expect(host.querySelector('[data-composer-accessories] [data-composer-formula-preview]')).toBeNull();
    expect(methods.getValue()).toBe('解释 $x^2');
    editor.blur();
    await vi.waitFor(() => expect(host.querySelector('[data-composer-formula-preview]')).toBeNull());
    editor.focus();
    methods.setValue('解释 $x^2$');
    await vi.waitFor(() => expect(methods.getValue()).toBe('解释 $x^2$'));
    expect(host.querySelector('[data-composer-formula-preview]')).toBeNull();
    methods.appendQuote('$$\n\\frac{a}{b}\n$$');
    flushSync();
    expect(host.querySelector('[data-composer-formula-preview]')).toBeNull();
    const text = '解释 $x^2$\n\n> $$\n> \\frac{a}{b}\n> $$\n\n';
    expect(methods.getValue()).toBe(text);
    expect(send).not.toHaveBeenCalled();
    host.querySelector('[contenteditable]')!.dispatchEvent(new KeyboardEvent(
      'keydown', { key: 'Enter', bubbles: true, cancelable: true },
    ));
    expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text }), expect.anything());
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('新会话未连接模型时仅提示打开通用模型设置', async () => {
  using _platform = vi.spyOn(appPlatform, 'os', 'get').mockReturnValue('ios');
  const openSettings = vi.spyOn(appView, 'selectSettingsPage').mockImplementation(() => {});
  const host = document.body.appendChild(document.createElement('div'));
  const bridge = {
    getPlatformOs: () => 'ios',
    getSessionSnapshot: () => null,
    loadUserEnv: async () => ({}),
    skillsList: async () => ({ data: [] }),
    modelConfigurationRead: async () => ({ modelProvider: 'openai', model: 'mock-openai' }),
    openAiCredentialStatus: async () => ({ type: 'required' }),
    listConnectedExecutionProviders: () => [],
    selectedExecutionEnvironment: () => null,
  };
  const component = mount(InputArea, {
    target: host,
    context: new Map<symbol, unknown>([
      [BRIDGE_CONTEXT_KEY, bridge],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, { profileSnapshot: readable([]) }],
    ]),
    props: { threadId: null },
  });
  try {
    await vi.waitFor(() => expect(host.textContent).toContain(m.chat_model_select_connected()));
    expect(host.textContent).not.toContain(m.chat_model_openai_auth_required());
    expect(host.textContent).not.toContain('mock-openai');
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === m.chat_model_open_settings())!
      .click();
    expect(openSettings).toHaveBeenCalledExactlyOnceWith('models');
  } finally {
    openSettings.mockRestore();
    await unmount(component);
    host.remove();
  }
});
