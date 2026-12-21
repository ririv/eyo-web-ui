// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import type { QueueManagementComposerMethods } from '../conversation/conversationQueue.svelte';
import InputArea from './InputArea.svelte';

vi.mock('$lib/plugins/pluginRuntimeContext', () => ({
  useAppPluginRuntimeContext: () => ({ runtime: {}, getInfrastructureState: () => 'starting' }),
}));

it('多行历史消息与原草稿之间过渡高度，并复用聚焦的编辑器', async () => {
  const bridge = {
    getPlatformOs: () => 'web',
    getSessionSnapshot: () => null,
    loadUserEnv: async () => ({}),
    skillsList: async () => ({ data: [] }),
    threadModelContext: async () => ({ modelProvider: 'openai', model: 'mock-openai' }),
    openAiCredentialStatus: async () => ({ type: 'chatgpt', email: 'mock@example.com', planType: 'plus' }),
  };
  const host = document.body.appendChild(document.createElement('div'));
  let methods: QueueManagementComposerMethods | undefined;
  const component = mount(InputArea, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      threadId: 'history-edit-motion',
      onsend: vi.fn(),
      onRef: (value) => { methods = value; },
    },
  });
  try {
    flushSync();
    const editor = host.querySelector<HTMLElement>('[contenteditable="true"]')!;
    const content = host.querySelector<HTMLElement>('[data-composer-content]')!;
    const layout = host.querySelector<HTMLElement>('[data-composer-height-region]')!;
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel, onfinish: null }));
    Object.defineProperty(layout, 'animate', { value: animate });
    let displayedHeight: number | null = null;
    const naturalHeight = () => editor.textContent === '较长的历史消息' ? 56 : 32;
    vi.spyOn(layout, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 390, displayedHeight ?? naturalHeight()));
    vi.spyOn(content, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 390, naturalHeight()));

    methods!.setValue('草稿');
    await vi.waitFor(() => expect(editor.textContent).toBe('草稿'));
    expect(animate).not.toHaveBeenCalled();

    methods!.setValue('较长的历史消息', 'resize');
    await vi.waitFor(() => expect(animate).toHaveBeenCalledWith(
      [{ height: '32px', overflow: 'clip' }, { height: '56px', overflow: 'clip' }],
      expect.objectContaining({ duration: 180 }),
    ));
    expect(document.activeElement).toBe(editor);

    displayedHeight = 44;
    cancel.mockImplementationOnce(() => { displayedHeight = null; });
    methods!.setValue('草稿', 'resize');
    await vi.waitFor(() => expect(animate).toHaveBeenLastCalledWith(
      [{ height: '44px', overflow: 'clip' }, { height: '32px', overflow: 'clip' }],
      expect.objectContaining({ duration: 180 }),
    ));
    expect(editor.textContent).toBe('草稿');
    expect(document.activeElement).toBe(editor);
  } finally {
    await unmount(component);
    host.remove();
  }
});
