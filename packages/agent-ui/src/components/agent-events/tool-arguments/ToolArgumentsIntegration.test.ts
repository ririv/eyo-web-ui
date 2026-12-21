// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExecStatus, type GuardianReviewItem, type JsonValue, type McpToolCall } from '../../../model/index.js';
import { agentUiHostContext } from '../../../host.js';
import * as m from '../../../paraglide/messages.js';
import ExecEventView from '../ExecEventView.svelte';
import FileChangeEventView from '../FileChangeEventView.svelte';
import McpToolEventView from '../McpToolEventView.svelte';
import { AGENT_EVENT_ICON_SIZE, AGENT_EVENT_TRAILING_SLOT_WIDTH } from '../styles.js';

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;
const actionSelector = `button[aria-label="${m.msg_tool_view_raw_arguments()}"]`;
const mcp: McpToolCall = {
  id: 'mcp', server: 'docs', environmentId: null, tool: 'lookup', arguments: { query: 'fibonacci', limit: 4 },
  state: { type: 'completed', durationMs: 100, result: {
    content: [{ type: 'text', text: 'tool result' }], structuredContent: null,
  } },
};

beforeEach(() => {
  target = document.createElement('div');
  document.body.append(target);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  target.remove();
});

function expectCallDetails(expectedArgs: JsonValue, expectedResult: string) {
  flushSync();
  const button = target.querySelector<HTMLButtonElement>(actionSelector)!;
  expect(button.querySelector('.lucide-code-xml')).not.toBeNull();
  flushSync(() => button.click());
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(JSON.parse(dialog.querySelector('pre')!.textContent!)).toEqual(expectedArgs);
  expect(dialog.querySelector('.tool-detail-card')).not.toBeNull();
  expect(dialog.querySelector(`section[aria-label="${m.msg_mcp_result()}"] pre`)?.textContent).toContain(expectedResult);
}

function touch(node: Element, type: string, x: number, y: number) {
  const event = new MouseEvent(`pointer${type}`, {
    bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'up' ? 0 : 1,
  });
  Object.assign(event, { pointerId: 1, pointerType: 'touch', isPrimary: true });
  flushSync(() => node.dispatchEvent(event));
}

function touchContact(node: Element, type: 'start' | 'move' | 'end' | 'cancel', x: number, y: number) {
  const point = { identifier: 1, clientX: x, clientY: y } as Touch;
  const event = new TouchEvent(`touch${type}`, {
    bubbles: true, cancelable: true, changedTouches: [point],
    touches: type === 'end' || type === 'cancel' ? [] : [point],
  });
  flushSync(() => node.dispatchEvent(event));
  return event;
}

function setTouchHit(hit: Element | null) {
  const descriptor = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hit });
  return () => {
    if (descriptor) Object.defineProperty(document, 'elementFromPoint', descriptor);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  };
}

function mountTouchRow(context?: ReturnType<typeof agentUiHostContext>) {
  const onToggle = vi.fn();
  component = mount(McpToolEventView, {
    target, context, props: { data: mcp, expanded: false, lineClass: '', onToggle },
  });
  flushSync();
  const row = target.querySelector<HTMLButtonElement>('.chat-agent-event-row')!;
  const phase = () => row.parentElement!.getAttribute('data-arguments-swipe');
  const swipeLeft = () => {
    touch(row, 'down', 180, 100);
    touch(row, 'move', 166, 101);
    touch(row, 'move', 120, 102);
    touch(row, 'up', 120, 102);
  };
  return { row, phase, swipeLeft, onToggle };
}

it('触屏左滑只露出原始参数按钮，点按钮后才打开参数面板', () => {
  const { row, phase, swipeLeft, onToggle } = mountTouchRow();
  swipeLeft();
  flushSync(() => row.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
  expect(phase()).toBe('revealed');
  expect(row.parentElement?.style.getPropertyValue('--agent-event-arguments-offset'))
    .toBe(`${AGENT_EVENT_TRAILING_SLOT_WIDTH}px`);
  expect(row.parentElement?.hasAttribute('data-arguments-touch-slot')).toBe(true);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(onToggle).not.toHaveBeenCalled();
  expectCallDetails(mcp.arguments, 'tool result');
  expect(phase()).toBe('panel');

  touch(document.body, 'down', 10, 200);
  expect(phase()).toBe('panel');
});

it('短快左滑在第一次横向移动时接管滚动，并从按下处计算位移', () => {
  const { row, phase, onToggle } = mountTouchRow();
  touch(row, 'down', 180, 100);
  touchContact(row, 'start', 180, 100);
  // 允许起步时的小幅竖向抖动，下一次移动已明确向左。
  expect(touchContact(row, 'move', 179, 103).defaultPrevented).toBe(false);
  touch(row, 'move', 179, 103);
  expect(touchContact(row, 'move', 165, 105).defaultPrevented).toBe(true);
  touch(row, 'move', 165, 105);
  expect(touchContact(row, 'move', 163, 123).defaultPrevented).toBe(true);
  touch(row, 'up', 163, 123);
  touchContact(row, 'end', 163, 123);
  expect(phase()).toBe('revealed');
  expect(onToggle).not.toHaveBeenCalled();
});

it('左滑未产生尾随点击时，第一次点击原始参数也不会被行手势拦截', () => {
  const { phase, swipeLeft, onToggle } = mountTouchRow();
  swipeLeft();
  const button = target.querySelector<HTMLButtonElement>(actionSelector)!;
  flushSync(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })));
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(phase()).toBe('panel');
  expect(onToggle).not.toHaveBeenCalled();
});

it('WebView 没有合成 click 时仍能开详情，触摸不改变宿主选择的居中对话框', () => {
  const selectSheet = vi.fn(() => undefined);
  const { phase, swipeLeft, onToggle } = mountTouchRow(agentUiHostContext({
    openExternalUrl: vi.fn(),
    localFileUrl: vi.fn(),
    toolArgumentsSheet: selectSheet,
  }));
  swipeLeft();
  const button = target.querySelector<HTMLButtonElement>(actionSelector)!;
  const restoreHit = setTouchHit(button);
  try {
    expect(touchContact(button, 'start', 300, 100).defaultPrevented).toBe(false);
    expect(touchContact(button, 'end', 301, 101).defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(selectSheet.mock.calls).toEqual([[]]);
    expect(phase()).toBe('panel');
    expect(onToggle).not.toHaveBeenCalled();
  } finally {
    restoreHit();
  }
});

it.each(['滑动', '取消', '移出'])('参数按钮上的%s不打开详情，也不拦截触摸', (gesture) => {
  const { row, phase, swipeLeft } = mountTouchRow();
  swipeLeft();
  const button = target.querySelector<HTMLButtonElement>(actionSelector)!;
  const restoreHit = setTouchHit(gesture === '移出' ? row : button);
  try {
    touchContact(button, 'start', 300, 100);
    if (gesture === '滑动') touchContact(button, 'move', 300, 120);
    if (gesture === '取消') touchContact(button, 'cancel', 300, 100);
    expect(touchContact(button, 'end', 301, 101).defaultPrevented).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(phase()).toBe('revealed');
  } finally {
    restoreHit();
  }
});

it('纵向滑动不露出入口，正常点按仍然展开预设', () => {
  const { row, phase, onToggle } = mountTouchRow();
  touch(row, 'down', 180, 100);
  touchContact(row, 'start', 180, 100);
  expect(touchContact(row, 'move', 177, 120).defaultPrevented).toBe(false);
  touch(row, 'move', 177, 120);
  // 起步是纵向，后来拐向左也不会把同一次滚动抢回来。
  expect(touchContact(row, 'move', 130, 140).defaultPrevented).toBe(false);
  touch(row, 'move', 130, 140);
  touch(row, 'up', 130, 140);
  touchContact(row, 'end', 130, 140);
  expect(phase()).toBeNull();
  touch(row, 'down', 160, 100);
  touch(row, 'up', 160, 100);
  flushSync(() => row.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
  expect(onToggle).toHaveBeenCalledOnce();
});

it('从外部按下或向右滑动都能收起当前入口', () => {
  const { row, phase, swipeLeft } = mountTouchRow();
  swipeLeft();
  touch(document.body, 'down', 10, 200);
  expect(phase()).toBeNull();
  expect(row.parentElement?.hasAttribute('data-arguments-touch-slot')).toBe(true);
  const mouseMove = new MouseEvent('pointermove', { bubbles: true, clientX: 170, clientY: 100 });
  Object.assign(mouseMove, { pointerType: 'mouse', pointerId: 2, isPrimary: true });
  flushSync(() => row.dispatchEvent(mouseMove));
  expect(row.parentElement?.hasAttribute('data-arguments-touch-slot')).toBe(false);

  swipeLeft();
  touch(row, 'down', 120, 100);
  touch(row, 'move', 132, 100);
  touch(row, 'move', 175, 100);
  touch(row, 'up', 175, 100);
  expect(phase()).toBeNull();
});

it('MCP 共用行尾入口，在同一张卡片中展示参数和结果', () => {
  const onToggle = vi.fn();
  component = mount(McpToolEventView, {
    target, props: { data: mcp, expanded: false, lineClass: '', onToggle },
  });
  expectCallDetails(mcp.arguments, 'tool result');
  expect(onToggle).not.toHaveBeenCalled();
});

it('命令行保留原始命令和工作目录，输出独立显示', () => {
  const command = '/bin/zsh -lc pwd';
  const cwd = '/workspace';
  component = mount(ExecEventView, {
    target, props: {
      data: { id: 'exec', command, cwd, displayCommand: 'pwd', status: ExecStatus.Success,
        output: 'tool result', durationMs: null, exitCode: 0 },
      expanded: false, lineClass: '', onToggle: vi.fn(),
    },
  });
  expectCallDetails({ command, cwd }, 'tool result');
});

it('没有原始参数的 MCP 记录仍可查看已有结果', () => {
  component = mount(McpToolEventView, {
    target, props: { data: { ...mcp, arguments: null }, expanded: false, lineClass: '', onToggle: vi.fn() },
  });
  expectCallDetails(null, 'tool result');
});

it('MCP 记录既没有参数也没有结果时不显示入口', () => {
  component = mount(McpToolEventView, {
    target, props: {
      data: { ...mcp, arguments: null, state: { type: 'running', progressMessage: null } },
      expanded: false, lineClass: '', onToggle: vi.fn(),
    },
  });
  flushSync();
  expect(target.querySelector(actionSelector)).toBeNull();
});

const deniedReview = { id: 'review', status: 'denied', rationale: null } satisfies Omit<GuardianReviewItem, 'action'>;
const rowProps = () => ({ expanded: false, lineClass: '', onToggle: vi.fn() });
it.each([
  {
    name: '命令', hasArguments: true,
    mountRow: () => mount(ExecEventView, { target, props: {
      ...rowProps(), data: {
        id: 'exec', status: ExecStatus.Failed, command: 'pwd', cwd: '/workspace', output: '',
        durationMs: null, exitCode: null,
        guardianReview: { ...deniedReview, action: { type: 'command', command: 'pwd', cwd: '/workspace' } },
      },
    } }),
  },
  {
    name: 'MCP', hasArguments: true,
    mountRow: () => mount(McpToolEventView, { target, props: {
      ...rowProps(), data: {
        ...mcp, state: { type: 'failed', result: null, errorMessage: 'tool failed', durationMs: null },
        guardianReview: { ...deniedReview, action: { type: 'mcpToolCall', server: 'docs', toolName: 'lookup' } },
      },
    } }),
  },
  {
    name: '文件修改', hasArguments: false,
    mountRow: () => mount(FileChangeEventView, { target, props: {
      ...rowProps(), data: {
        id: 'patch', status: ExecStatus.Failed, fileCount: 0, changes: [], output: '',
        guardianReview: { ...deniedReview, action: { type: 'applyPatch', cwd: '/workspace', files: ['README.md'] } },
      },
    } }),
  },
])('$name 行直接使用共用状态格，失败在前、审批在后', ({ hasArguments, mountRow }) => {
  component = mountRow();
  flushSync();
  const header = target.querySelector('.agent-event-header')!;
  const status = header.querySelector(':scope > .chat-agent-event-row > .agent-event-trailing')!;
  expect(Array.from(status.children).map((badge) => badge.querySelector('svg')?.getAttribute('class')))
    .toEqual([expect.stringContaining('lucide-x'), expect.stringContaining('lucide-shield-x')]);
  expect(header.querySelector(':scope > .agent-event-arguments-slot') !== null).toBe(hasArguments);
});

it('原始参数入口独立于状态格，鼠标打开时不留下按钮焦点', () => {
  component = mount(McpToolEventView, {
    target, props: {
      data: { ...mcp, state: { type: 'failed', result: null, errorMessage: 'tool failed', durationMs: null } },
      expanded: false, lineClass: '', onToggle: vi.fn(),
    },
  });
  flushSync();
  const button = target.querySelector<HTMLButtonElement>(actionSelector)!;
  const badge = target.querySelector('[aria-label="tool failed"]')!;
  expect(button.closest('.agent-event-header > .agent-event-arguments-slot')).not.toBeNull();
  expect(badge.closest('.col-start-3')).not.toBeNull();
  expect(button.classList.contains('hover:text-text-primary')).toBe(true);
  expect(button.classList.contains('hover:bg-surface-hover')).toBe(false);
  const icons = [
    target.querySelector('.agent-event-row-leading-icon svg'),
    target.querySelector('.agent-event-row-chevron svg'),
    button.querySelector('svg'),
    badge.querySelector('svg'),
  ];
  for (const icon of icons) {
    expect(icon?.getAttribute('width')).toBe(String(AGENT_EVENT_ICON_SIZE));
    expect(icon?.getAttribute('height')).toBe(String(AGENT_EVENT_ICON_SIZE));
  }
  button.focus();
  flushSync(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(document.activeElement).not.toBe(button);
});
