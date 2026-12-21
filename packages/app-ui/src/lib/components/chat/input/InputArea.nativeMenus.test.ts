// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount, untrack } from 'svelte';
import InputArea from './InputArea.svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { applyNativeEditorNotification, nativeEditorHost } from '$lib/bridge/nativeEditor.svelte';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import type { QueueManagementComposerMethods } from '../conversation/conversationQueue.svelte';

const native = vi.hoisted(() => vi.fn());
vi.mock('$lib/appServer/runtime/dispatcher', () => ({
  transport: {},
  callNativeUiHost: native,
  isMobileWebView: () => window.codexBridge?.platform === 'ios' || window.codexBridge?.platform === 'android',
}));
vi.mock('$lib/bridge/nativeTheme', () => ({
  observeNativePalette: (changed: (value: Record<string, number>) => void) => {
    changed({
      text: 0,
      muted: 0,
      secondary: 0,
      surface: 0,
      glass: 0,
      border: 0,
      borderPopover: 0,
      accent: 0,
      accentText: 0,
    });
    return () => {};
  },
}));
vi.mock('$lib/plugins/pluginRuntimeContext', () => ({
  useAppPluginRuntimeContext: () => ({ runtime: {}, getInfrastructureState: () => 'starting' }),
}));

let component: ReturnType<typeof mount>;
afterEach(async () => {
  if (component) await unmount(component);
  nativeEditorHost.available = false;
  nativeEditorHost.webOverlayDepth = 0;
  document.body.replaceChildren();
  native.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(threadId: string | null = 'thread', rpc = vi.fn()) {
  nativeEditorHost.available = true;
  native.mockImplementation(async (_method, params) =>
    params.action === 'open'
      ? {
          type: 'snapshot',
          editorId: params.editorId,
          revision: 3,
          content: { text: '保留草稿', mentions: [] },
          selectionStart: 4,
          selectionEnd: 4,
          height: 104,
          focused: false,
        }
      : {},
  );
  let methods: QueueManagementComposerMethods;
  let dismiss: () => void = () => {};
  const write = vi.fn().mockResolvedValue({});
  const selectThreadModel = vi.fn(async (params) => params);
  const bridge = {
    rpc,
    openAiCredentialStatus: async () => ({ type: 'required' }),
    usesLocalExecutionEnvironment: () => true,
    selectedExecutionEnvironment: () => null,
    getCodexHome: () => '/mock',
    getPlatformOs: () => 'android',
    getSessionSnapshot: () => null,
    skillsList: async () => ({
      data: [{ skills: [{ name: 'chat', description: 'Chat', path: '/skills/chat', enabled: true }] }],
    }),
    subscribe: () => () => {},
    modelConfigurationRead: async () => ({
      modelProvider: 'custom',
      model: 'local-one',
      reasoningEffort: null,
      serviceTier: null,
    }),
    threadModelContext: async () => ({
      modelProvider: 'custom',
      model: 'local-one',
      reasoningEffort: null,
      serviceTier: null,
    }),
    loadUserEnv: async () => ({
      CUSTOM_BASE_URL: 'http://localhost:8080',
      CUSTOM_MODEL_NAME: 'local-one',
    }),
    providerModelCatalog: async (providerId: string) => ({ providerId, models: [] }),
    modelConfigurationWrite: write,
    selectThreadModelConfiguration: selectThreadModel,
  };
  const host = document.createElement('div');
  document.body.append(host);
  component = mount(InputArea, {
    target: host,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, bridge],
      [
        Symbol.for('shared-kit-svelte.dismiss-layer'),
        {
          register(layer: { dismiss: () => void }) {
            dismiss = layer.dismiss;
            untrack(() => nativeEditorHost.webOverlayDepth++);
            return () => {
              untrack(() => nativeEditorHost.webOverlayDepth--);
            };
          },
        },
      ],
    ]),
    props: {
      threadId,
      onRef: (value) => {
        methods = value;
      },
    },
  });
  await vi.waitFor(() => {
    flushSync();
    expect(native.mock.calls.some(([, p]) => p.action === 'open')).toBe(true);
    expect(latest().controls.find((c: { id: string }) => c.id === 'models')?.enabled).toBe(true);
  });
  const editorId = native.mock.calls.find(([, p]) => p.action === 'open')![1].editorId;
  function latest() {
    return native.mock.calls.filter(([, p]) => p.presentation).at(-1)![1].presentation;
  }
  function open(actionId: string) {
    applyNativeEditorNotification('host/nativeEditorChanged', {
      editorId,
      type: 'action',
      actionId,
    });
  }
  async function settled() {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
  }
  return {
    editorId,
    open,
    latest,
    settled,
    write,
    selectThreadModel,
    close: () => dismiss(),
    draft: () => methods!.getValue(),
  };
}

it('原生快照在技能、公式和失焦之间切换，不遮住输入栏或写回预览分隔符', async () => {
  const { editorId, latest, settled, draft } = await render();
  async function update(text: string, revision: number, caret = text.length, focused = true) {
    applyNativeEditorNotification('host/nativeEditorChanged', {
      type: 'snapshot', editorId, revision, content: { text, mentions: [] },
      selectionStart: caret, selectionEnd: caret, height: 104, focused,
    });
    await settled();
    expect(draft()).toBe(text);
    expect(latest().visibility).toBe('visible');
    return {
      skill: latest().controls.some((c: { id: string }) => c.id === 'skill:/skills/chat'),
      preview: !!document.querySelector('[data-composer-formula-preview] .katex'),
    };
  }
  const menu = { skill: true, preview: false };
  const formula = { skill: false, preview: true };
  const hidden = { skill: false, preview: false };
  expect(await update('$', 4)).toEqual(menu);
  expect(await update('$ch', 5)).toEqual(menu);
  expect(await update('$ch^2', 6)).toEqual(formula);
  expect(await update('$ch^2$', 7)).toEqual(hidden);
  expect(await update('$ch^2$', 7, 3)).toEqual(formula);
  expect(await update('$ch^2$', 7, 3, false)).toEqual(hidden);
  expect(await update('$ch^2$', 7, 3)).toEqual(formula);
  expect(await update('$ch^2$ $', 8)).toEqual(menu);
  expect(await update('$$\nx^2\n$', 9)).toEqual(formula);
  expect(await update('$$\nx^2\n$$', 10)).toEqual(hidden);
  expect(await update('$$\nx^2\n$$', 10, 4)).toEqual(formula);
});

it('原生加号打开原有操作抽屉，切换计划与关闭后保留草稿', async () => {
  const { open, latest, settled, close, draft } = await render();
  expect(latest().controls.find((c: { id: string }) => c.id === 'more').type).toBe('action');
  open('more');
  await settled();
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog).not.toBeNull();
  (dialog.querySelector('[role="switch"]') as HTMLButtonElement).click();
  await settled();
  expect(latest().controls.some((c: { id: string }) => c.id === 'disablePlan')).toBe(true);
  expect(latest().visibility).toBe('covered');
  close();
  await settled();
  expect(latest().visibility).toBe('visible');
  expect(draft()).toBe('保留草稿');
});

it('没有宿主选择器时，「文件」打开独立文件控件，不插入 @', async () => {
  const { open, settled, draft } = await render();
  open('more');
  await settled();
  const input = document.querySelector<HTMLInputElement>('input[type=file]:not([accept])')!;
  const click = vi.spyOn(input, 'click');
  const addFile = [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')].find(
    (button) => button.textContent?.trim() === m.input_add_file(),
  )!;
  addFile.click();
  expect(click).toHaveBeenCalledOnce();
  input.dispatchEvent(new Event('cancel'));
  await settled();
  expect(draft()).toBe('保留草稿');
  expect(native.mock.calls.some(([, params]) => params.action === 'triggerFile')).toBe(false);
});

it.each([
  ['photos', m.input_photos],
  ['capture', m.input_capture],
  ['file', m.input_add_file],
] as const)('宿主选择器直接打开 %s，不触发上传菜单，允许移除附件', async (source, label) => {
  const result = source === 'file'
    ? { type: 'file', name: '报告.pdf', path: '/tmp/doc/报告.pdf' }
    : { type: 'image', name: '照片.jpg', url: 'data:image/jpeg;base64,/9j/' };
  const pick = vi.fn().mockResolvedValue({ type: 'picked', attachments: [result] });
  vi.stubGlobal('codexBridge', { platform: source === 'capture' ? 'android' : 'ios' });
  const { open, settled, draft } = await render('thread', pick);
  open('more');
  await settled();
  const click = vi.spyOn(HTMLInputElement.prototype, 'click');
  const button = [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
    .find((button) => button.textContent?.trim() === label())!;
  button.click();
  await settled();
  expect(pick).toHaveBeenCalledExactlyOnceWith('i-platform/pickComposerAttachments', expect.objectContaining({ source }));
  expect(click).not.toHaveBeenCalled();
  click.mockRestore();
  expect(draft()).toBe('保留草稿');
  const selector = source === 'file' ? '[title="报告.pdf"]' : 'img[alt="照片.jpg"]';
  expect(document.querySelector(selector)).not.toBeNull();
  const remove = source === 'file' ? m.input_remove_file() : m.input_remove_photo();
  document.querySelector<HTMLButtonElement>(`button[title="${remove}"]`)!.click();
  flushSync();
  expect(document.querySelector(selector)).toBeNull();
});

it('iCloud 附件选择后继续保留草稿，并从下载中更新为可读', async () => {
  const path = '/icloud/报告.pdf';
  const pick = vi.fn().mockResolvedValue({ type: 'picked', attachments: [{
    type: 'file', path, name: '报告.pdf', cloud: { status: 'downloading' },
  }] });
  const read = vi.fn()
    .mockResolvedValueOnce({ status: 'downloading', percent: 42 })
    .mockResolvedValue({ status: 'ready' });
  vi.stubGlobal('codexBridge', {
    platform: 'ios',
    composerAttachmentCloudStatus: read,
  });
  const { open, settled, draft } = await render('cloud-attachment-test', pick);
  open('more');
  await settled();
  [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
    .find((button) => button.textContent?.trim() === m.input_add_file())!.click();
  await settled();
  expect(document.body.textContent).toContain(m.input_file_cloud_downloading());
  expect(draft()).toBe('保留草稿');
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain(m.input_file_cloud_progress({ percent: 42 }));
  }, { timeout: 3000 });
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain(m.input_file_cloud_ready());
  }, { timeout: 3000 });
  expect(read.mock.calls).toEqual([[path], [path]]);
  document.querySelector<HTMLButtonElement>(`button[title="${m.input_remove_file()}"]`)!.click();
});

it('取消拍照时不报错、不改草稿，之后仍能重新拍照', async () => {
  vi.stubGlobal('codexBridge', { platform: 'ios' });
  const photo = { type: 'image', name: '重新拍摄.jpg', url: 'data:image/jpeg;base64,/9j/' };
  const pick = vi.fn().mockResolvedValueOnce({ type: 'cancelled' })
    .mockResolvedValueOnce({ type: 'picked', attachments: [photo] });
  const error = vi.spyOn(sharedMessageStore, 'error');
  const { open, settled, draft } = await render('camera-cancellation', pick);
  const shoot = async () => {
    open('more');
    await settled();
    [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
      .find((button) => button.textContent?.trim() === m.input_capture())!.click();
    await settled();
  };
  const selector = 'img[alt="重新拍摄.jpg"]';

  await shoot();
  expect(error).not.toHaveBeenCalled();
  expect(document.querySelector(selector)).toBeNull();
  expect(draft()).toBe('保留草稿');
  expect(pick).toHaveBeenCalledExactlyOnceWith('i-platform/pickComposerAttachments', {
    source: 'capture',
    permissionCopy: {
      deniedTitle: m.input_camera_denied_title(),
      deniedMessage: m.input_camera_denied_message(),
      openSettings: m.input_camera_open_settings(),
      close: m.common_close(),
    },
  });

  await shoot();
  expect(pick).toHaveBeenCalledTimes(2);
  expect(document.querySelector(selector)).not.toBeNull();
  expect(draft()).toBe('保留草稿');
});

it('Android 选到不可读原件时明确提示，不打开网页上传也不插入附件', async () => {
  vi.stubGlobal('codexBridge', { platform: 'android' });
  const pick = vi.fn().mockResolvedValue({ type: 'fileReferenceUnavailable' });
  const error = vi.spyOn(sharedMessageStore, 'error').mockReturnValue(1);
  const { open, settled, draft } = await render('unreadable-attachment', pick);
  const click = vi.spyOn(HTMLInputElement.prototype, 'click');
  open('more');
  await settled();
  [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
    .find((button) => button.textContent?.trim() === m.input_add_file())!.click();
  await settled();
  expect(pick).toHaveBeenCalledExactlyOnceWith('i-platform/pickComposerAttachments', { source: 'file' });
  expect(error).toHaveBeenCalledExactlyOnceWith(m.input_file_reference_unavailable());
  expect(click).not.toHaveBeenCalled();
  expect(document.querySelector(`button[title="${m.input_remove_file()}"]`)).toBeNull();
  expect(draft()).toBe('保留草稿');
});

it.each([
  [m.input_photos, 'input[type="file"]:not([capture])'],
  [m.input_capture, 'input[type="file"][capture="environment"]'],
])('四列附件的照片与拍摄打开对应选择器，并把照片留在草稿', async (label, selector) => {
  const { open, settled } = await render();
  open('more');
  await settled();
  const group = [...document.querySelectorAll('[role="group"]')]
    .find((node) => node.getAttribute('aria-label') === m.input_attachments())!;
  const buttons = [...group.querySelectorAll('button')];
  expect(buttons.map((button) => button.textContent?.trim())).toEqual([
    m.input_photos(), m.input_capture(), m.input_add_file(), m.sketch_title(),
  ]);
  const input = document.querySelector<HTMLInputElement>(selector)!;
  const click = vi.spyOn(input, 'click');
  buttons.find((button) => button.textContent?.trim() === label())!.click();
  expect(click).toHaveBeenCalledOnce();
  const photo = new File(['image'], 'photo.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [photo] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => {
    flushSync();
    expect(document.querySelector('img[alt="photo.png"]')).not.toBeNull();
  });
  document.querySelector<HTMLButtonElement>(`button[title="${m.input_remove_photo()}"]`)!.click();
  flushSync();
  expect(document.querySelector('img[alt="photo.png"]')).toBeNull();
});

it('原生模型按钮打开共享选择内容，切换会话模型不重写连接定义', async () => {
  const { open, latest, settled, close, write, selectThreadModel, draft } = await render();
  expect(latest().controls.find((c: { id: string }) => c.id === 'models').type).toBe('action');
  open('models');
  await settled();
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog).not.toBeNull();
  const choice = [...dialog.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === 'local-one',
  )!;
  choice.click();
  await settled();
  expect(write).not.toHaveBeenCalled();
  expect(selectThreadModel).toHaveBeenCalledWith(
    expect.objectContaining({ threadId: 'thread', model: 'local-one' }),
  );
  expect(latest().visibility).toBe('covered');
  close();
  await settled();
  expect(latest().visibility).toBe('visible');
  expect(draft()).toBe('保留草稿');
});

it('原生新会话输入栏不展示执行环境和目录，也不挂载 Web 替代入口', async () => {
  const { latest } = await render(null);
  const controls = latest().controls as { id: string; section?: string }[];
  expect(controls.map((control) => control.id)).not.toContain('environment');
  expect(controls.map((control) => control.id)).not.toContain('directory');
  expect(controls.filter((control) => control.section === 'top')).toEqual([]);
  expect(document.querySelector('[data-native-composer]')).not.toBeNull();
  expect(document.querySelector('button')).toBeNull();
});
