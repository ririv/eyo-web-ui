// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { agentUiHostContext, type AgentUiHost } from '../../host.js';
import { ChatRenderItemType, ExecStatus, type ChatRenderItem } from '../../model/index.js';
import ChatRenderItemView from './ChatRenderItemView.svelte';
import type { PreserveElementPosition } from './preserveElementPosition.js';

let view: ReturnType<typeof mount> | undefined;

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function render(
  first: ChatRenderItem,
  onPreserveElementPosition?: PreserveElementPosition,
  localFileUrl: AgentUiHost['localFileUrl'] = vi.fn(),
) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const source = writable(first);
  const item = fromStore(source);
  view = mount(ChatRenderItemView, {
    target: document.body,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl }),
    props: {
      get item() {
        return item.current;
      },
      onPreserveElementPosition,
    },
  });
  flushSync();
  return {
    button: () =>
      document.querySelector<HTMLButtonElement>('.chat-agent-event-row[aria-expanded]')!,
    update(next: ChatRenderItem) {
      source.set(next);
      flushSync();
    },
  };
}

describe('Agent 事件开合由用户控制', () => {
  const screenshotSrc = 'data:image/png;base64,iVBORw0KGgo=';
  const dynamicTool = {
    type: ChatRenderItemType.ClientToolCall,
    data: {
      id: 'picture-tool',
      namespace: 'example',
      tool: 'capture',
      status: ExecStatus.Running,
      presentation: { type: 'generic', arguments: {} },
      output: null,
      imageUrls: [],
      durationMs: null,
    },
  } satisfies ChatRenderItem;

  it('查看图像默认展开，加载完成不推翻用户的收起操作', async () => {
    const preview = Promise.withResolvers<{ url: string }>();
    const item = {
      type: ChatRenderItemType.ImageView,
      data: { id: 'view-image', path: '/mock/preview.png' },
    } satisfies ChatRenderItem;
    const { button } = render(item, undefined, () => preview.promise);
    expect(button().ariaExpanded).toBe('true');
    flushSync(() => button().click());
    expect(button().ariaExpanded).toBe('false');
    preview.resolve({ url: '/preview.png' });
    await tick();
    await tick();
    expect(button().ariaExpanded).toBe('false');
    const content = document.querySelector('.selectable-content img')?.closest('.selectable-content');
    expect(content?.parentElement?.style.height).toBe('0px');
  });

  it('只带图片的生成事件也默认展开', async () => {
    const { button } = render({
      type: ChatRenderItemType.ImageGeneration,
      data: { id: 'generated', status: 'completed', revisedPrompt: null, savedPath: '/image.png',
        output: { type: 'file', fileId: 'generated' } },
    }, undefined, async () => ({ url: '/preview.png' }));
    await tick();
    expect(button().ariaExpanded).toBe('true');
    expect(document.querySelector('.selectable-content img')).not.toBeNull();
  });

  it('图片晚到时会自动展开仍使用默认策略的工具事件', () => {
    const { button, update } = render(dynamicTool);
    expect(button().ariaExpanded).toBe('false');
    update({ ...dynamicTool, data: { ...dynamicTool.data, imageUrls: [screenshotSrc] } });
    expect(button().ariaExpanded).toBe('true');
    expect(document.querySelector('.selectable-content img')).not.toBeNull();
  });

  it('工具已经手动收起时，晚到的图片不会重新展开详情', () => {
    const { button, update } = render(dynamicTool);
    flushSync(() => button().click());
    flushSync(() => button().click());
    update({ ...dynamicTool, data: { ...dynamicTool.data, imageUrls: [screenshotSrc] } });
    expect(button().ariaExpanded).toBe('false');
  });

  it('点标题内部时，用标题按钮锚定展开与收起，流式更新不抢锚点', () => {
    const command = {
      type: ChatRenderItemType.Exec,
      data: {
        id: 'anchored-exec',
        command: 'test',
        commandActions: [],
        status: ExecStatus.Running,
        output: 'running\n',
        exitCode: null,
        durationMs: null,
      },
    } satisfies ChatRenderItem;
    const preserve = vi.fn<PreserveElementPosition>((_element, change) => change());
    const { button, update } = render(command, preserve);
    const title = button();
    const inner = title.querySelector('div')!;

    inner.click();
    flushSync();
    expect(preserve.mock.calls[0]).toEqual([title, expect.any(Function), 'disclosure-open']);
    expect(title.ariaExpanded).toBe('true');

    update({ ...command, data: { ...command.data, output: 'finished\n' } });
    expect(preserve).toHaveBeenCalledOnce();

    inner.click();
    flushSync();
    expect(preserve.mock.calls[1]).toEqual([title, expect.any(Function), 'disclosure-close']);
    expect(title.ariaExpanded).toBe('false');
  });

  it('命令输出流式更新、完成和重新运行都不改变手动状态', () => {
    const command = {
      type: ChatRenderItemType.Exec,
      data: {
        id: 'exec',
        command: 'test',
        commandActions: [],
        status: ExecStatus.Running,
        output: 'running\n',
        exitCode: null,
        durationMs: null,
      },
    } satisfies ChatRenderItem;
    const { button, update } = render(command);
    expect(button().ariaExpanded).toBe('false');
    expect(document.body.querySelector('[data-tool-detail-scroll]')).toBeNull();
    button().click();
    flushSync();
    expect(button().ariaExpanded).toBe('true');
    update({ ...command, data: { ...command.data, output: 'running\npassed' } });
    expect(document.body.textContent).toContain('passed');
    const header = button();
    expect(header.querySelector('.chat-caption-text')).toBeNull();
    update({
      ...command,
      data: { ...command.data, status: ExecStatus.Success, exitCode: 0, durationMs: 5_200 },
    });
    expect(button()).toBe(header);
    const duration = header.querySelector('.chat-caption-text');
    expect(duration?.textContent).toBe('5s');
    expect(duration?.parentElement?.classList.contains('items-baseline')).toBe(true);
    expect(duration?.classList.contains('self-center')).toBe(false);
    expect(duration?.classList.contains('leading-none')).toBe(true);
    expect(button().ariaExpanded).toBe('true');
    button().click();
    flushSync();
    update(command);
    expect(header.querySelector('.chat-caption-text')).toBeNull();
    expect(button().ariaExpanded).toBe('false');
  });

  const streamingReasoning = {
    type: ChatRenderItemType.Reasoning,
    data: {
      id: 'reasoning',
      summary: ['进度摘要'],
      content: '思考详情',
      isStreaming: true,
    },
  } satisfies ChatRenderItem;

  it('思考开始、正文增加和完成都不会自动展开', () => {
    const { button, update } = render(streamingReasoning);
    expect(button().ariaExpanded).toBe('false');
    expect(document.querySelector('[data-tool-detail-scroll]')).toBeNull();
    update({ ...streamingReasoning, data: { ...streamingReasoning.data, content: '持续生成的思考详情' } });
    expect(button().ariaExpanded).toBe('false');
    update({ ...streamingReasoning, data: { ...streamingReasoning.data, isStreaming: false } });
    expect(button().ariaExpanded).toBe('false');
    expect(document.querySelector('[data-tool-detail-scroll]')).toBeNull();
  });

  it('手动展开思考复用命令的限高窗口，结束不收起也不重建窗口', () => {
    const preserve = vi.fn<PreserveElementPosition>((_element, change) => change());
    const { button, update } = render(streamingReasoning, preserve);
    const header = button();
    button().click();
    flushSync();
    expect(button().ariaExpanded).toBe('true');
    expect(preserve).toHaveBeenCalledWith(header, expect.any(Function), 'disclosure-open');
    const scroll = document.querySelector<HTMLElement>('[data-tool-detail-scroll]')!;
    expect(scroll.style.getPropertyValue('--tool-detail-lines')).toBe('8');
    expect(scroll.querySelector('.markdown-content')?.textContent).toContain('思考详情');
    update({ ...streamingReasoning, data: { ...streamingReasoning.data, isStreaming: false } });
    expect(button().ariaExpanded).toBe('true');
    expect(document.querySelector('[data-tool-detail-scroll]')).toBe(scroll);
    expect(preserve).toHaveBeenCalledOnce();
    button().click();
    flushSync();
    expect(button().ariaExpanded).toBe('false');
    expect(preserve).toHaveBeenLastCalledWith(header, expect.any(Function), 'disclosure-close');
  });
});
