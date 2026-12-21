// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import type { TaskTrackAppearance } from '@ririv/shared-kit';
import TaskTrack from './TaskTrack.svelte';
import { PlanStepStatus, type SubagentNode } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';
import { TASK_PILL_ACTIVE_CLASS } from '../../styles/taskPill.js';
import { AGENT_EVENT_DETAIL_DIVIDER_CLASS, TERMINAL_ROW_BLOCK_PADDING_CLASS } from '../agent-events/styles.js';

class TestPointerEvent extends MouseEvent {
  pointerType: string;
  pointerId = 1;
  isPrimary = true;
  constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) {
    super(type, { bubbles: true, cancelable: true, ...init });
    this.pointerType = init.pointerType ?? 'touch';
  }
}

let host: HTMLElement;
let component: ReturnType<typeof mount>;
let heightChanged: ReturnType<typeof vi.fn<(height: number) => void>>;
const resizeCallbacks = new Map<Element, ResizeObserverCallback>();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  // jsdom 不执行真实布局；需要高度的用例显式提供尺寸。
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(element: Element) { resizeCallbacks.set(element, this.callback); }
      unobserve(element: Element) { resizeCallbacks.delete(element); }
      disconnect() {}
    },
  );
  host = document.createElement('div');
  document.body.append(host);
  heightChanged = vi.fn<(height: number) => void>();
  mountPlan('thread-a', 'bottom');
});

function mountPlan(
  threadId: string,
  placement: 'top' | 'bottom',
  appearance = () => undefined as TaskTrackAppearance | undefined,
) {
  component = mount(TaskTrack, {
    target: host,
    props: {
      threadId,
      placement,
      get appearance() {
        return appearance();
      },
      plan: {
        id: 'plan',
        explanation: '测试计划',
        steps: [{ text: '验证长按预览', status: PlanStepStatus.InProgress }],
      },
      tasks: [],
      onCleanBackgroundTasks: vi.fn(),
      onStopBackgroundTask: vi.fn(),
      onPanelHeightChange: heightChanged,
    },
  });
  flushSync();
}

afterEach(async () => {
  await unmount(component);
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function pill() {
  return host.querySelector<HTMLButtonElement>('.task-pill-track button')!;
}
function pillText() {
  return pill().textContent?.replace(/\s+/g, ' ').trim();
}
/** 胶囊会带上进行中条目的名称，面板内容需要单独取。 */
function panelText() {
  return host.querySelector('.task-track > [role="presentation"]')?.textContent ?? '';
}

/** 固定展开态才带激活填充；悬浮预览只打开面板，不改变胶囊填充。 */
function isPinned() {
  return TASK_PILL_ACTIVE_CLASS.split(' ').every((cls) => pill().classList.contains(cls));
}
function pointer(
  target: EventTarget,
  type: string,
  init: MouseEventInit & { pointerType?: string } = {},
) {
  target.dispatchEvent(new TestPointerEvent(type, init));
  flushSync();
}
function click() {
  pill().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  flushSync();
}

function pinnedPanelHeader() {
  return host.querySelector(`button[aria-label="${m.chat_task_unpin()}"]`)?.closest('header');
}
function pinButton() {
  return host.querySelector<HTMLButtonElement>(`button[aria-label="${m.chat_task_pin()}"]`);
}
function longHold() {
  pointer(pill(), 'pointerdown');
  vi.advanceTimersByTime(450);
  flushSync();
}

it('直接呈现插件提供的样式，插件卸载后恢复中性色且不重建按钮', async () => {
  const paint = {
    foreground: 'blue',
    fill: 'linear-gradient(blue, green)',
    activeFill: 'none',
    badgeFill: 'green',
  };
  const decorate = vi.fn(() => ({ plan: paint }));
  const plugin = fromStore(writable<TaskTrackAppearance | undefined>(() => decorate));
  await unmount(component);
  mountPlan('thread-a', 'top', () => plugin.current);
  const button = pill();
  expect(decorate).toHaveBeenCalledWith(['plan'], 'light');
  expect(button.style.getPropertyValue('--task-pill-ink')).toBe(paint.foreground);
  expect(button.style.getPropertyValue('--task-pill-fill')).toBe(paint.fill);

  plugin.current = undefined;
  flushSync();
  expect(pill()).toBe(button);
  expect(button.style.getPropertyValue('--task-pill-ink')).toBe('');
  expect(button.classList.contains('text-text-secondary')).toBe(true);
  expect(button.style.getPropertyValue('--task-pill-fill')).toBe('');
});

describe('任务胶囊长按预览', () => {
  it('长按只打开临时预览，松手后的补发点击不固定展开', () => {
    longHold();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    expect(panelText()).toContain('验证长按预览');
    expect(isPinned()).toBe(false);
    expect(host.querySelector(`[aria-label="${m.chat_task_unpin()}"]`)).toBeNull();
    expect(pill().hasAttribute('data-long-press-feedback')).toBe(true);
    pointer(pill(), 'pointerup');
    click();
    expect(pill().hasAttribute('data-long-press-feedback')).toBe(false);
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    expect(isPinned()).toBe(false);
    expect(heightChanged).not.toHaveBeenCalled();
  });

  it.each(['pointerup', 'pointercancel'])('松手落在预览面板或发生 %s 时关闭', (event) => {
    longHold();
    const panel = host.querySelector<HTMLElement>('.selectable-content')!;
    pointer(pill(), 'pointerleave');
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    pointer(panel, event);
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    expect(pill().hasAttribute('data-long-press-feedback')).toBe(false);
    expect(heightChanged).not.toHaveBeenCalled();
  });

  it('Escape 可提前关闭预览', () => {
    longHold();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('false');
  });

  it('键盘菜单键临时打开，不留下等指针松手才会关闭的预览', () => {
    pill().dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, detail: 0 }),
    );
    flushSync();
    expect(pinButton()).not.toBeNull();
    expect(isPinned()).toBe(false);
  });

  it('横滑或提前松手不预览，短按仍能临时打开', () => {
    pointer(pill(), 'pointerdown');
    pointer(pill(), 'pointermove', { clientX: 30 });
    vi.advanceTimersByTime(450);
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    pointer(pill(), 'pointerdown');
    vi.advanceTimersByTime(150);
    pointer(pill(), 'pointerup');
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    click();
    expect(pinButton()).not.toBeNull();
    expect(isPinned()).toBe(false);
  });

  it('面板内的固定按钮可固定预览，也可取消固定并收起', () => {
    pointer(pill(), 'pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(500);
    flushSync();
    host.querySelector<HTMLButtonElement>(`[aria-label="${m.chat_task_pin()}"]`)!.click();
    flushSync();
    expect(isPinned()).toBe(true);
    expect(pinnedPanelHeader()?.textContent?.trim()).toBe(m.msg_plan_title());
    host.querySelector<HTMLButtonElement>(`[aria-label="${m.chat_task_unpin()}"]`)!.click();
    flushSync();
    expect(isPinned()).toBe(false);
    expect(pill().getAttribute('aria-expanded')).toBe('false');
  });

  it('没有补发点击时，下次短按不被旧标记吞掉', () => {
    longHold();
    pointer(pill(), 'pointercancel');
    pointer(pill(), 'pointerdown');
    pointer(pill(), 'pointerup');
    click();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    expect(isPinned()).toBe(false);
  });

  it('桌面悬浮停留 500ms 后才预览，移出后关闭', () => {
    pointer(pill(), 'pointerenter', { pointerType: 'mouse' });
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    vi.advanceTimersByTime(499);
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    vi.advanceTimersByTime(1);
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    pointer(pill(), 'pointerleave', { pointerType: 'mouse' });
    vi.advanceTimersByTime(80);
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('false');
  });

  it('悬浮时间不足时不显示预览', () => {
    pointer(pill(), 'pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(150);
    pointer(pill(), 'pointerleave', { pointerType: 'mouse' });
    vi.advanceTimersByTime(300);
    flushSync();

    expect(pill().getAttribute('aria-expanded')).toBe('false');
    expect(panelText()).not.toContain('验证长按预览');
  });
});

describe('任务面板点击展开', () => {
  it('步骤进行中时带上名称，步骤结束后收起名称并保留原来的胶囊、图标和徽标', async () => {
    await unmount(component);
    const matchMedia = window.matchMedia.bind(window);
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      const result = matchMedia(query);
      if (query === '(prefers-reduced-motion: reduce)') Object.defineProperty(result, 'matches', { value: true });
      return result;
    });
    try {
      const status = fromStore(writable<PlanStepStatus>(PlanStepStatus.InProgress));
      component = mount(TaskTrack, {
        target: host,
        props: {
          threadId: 'thread-a',
          get plan() {
            return { id: 'plan', steps: [{ text: '验证长按预览', status: status.current }] };
          },
          tasks: [],
          onCleanBackgroundTasks: vi.fn(),
          onStopBackgroundTask: vi.fn(),
        },
      });
      flushSync();
      const button = pill();
      const summary = button.firstElementChild;
      expect(pillText()).toBe('0/1 验证长按预览');

      status.current = PlanStepStatus.Completed;
      flushSync();
      await vi.waitFor(() => expect(pillText()).toBe('1/1'));
      expect(pill()).toBe(button);
      expect(button.firstElementChild).toBe(summary);
    } finally {
      media.mockRestore();
    }
  });

  it('临时展开不随指针离开关闭，只由外部点击或再次点击胶囊收起', () => {
    click();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    expect(isPinned()).toBe(false);
    pointer(pill(), 'pointerleave', { pointerType: 'mouse' });
    vi.advanceTimersByTime(600);
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    pinButton()!.closest('header')!.click();
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    document.body.click();
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('false');

    click();
    click();
    expect(pill().getAttribute('aria-expanded')).toBe('false');
  });

  it('图钉固定后，外部点击和 Escape 不再关闭面板', () => {
    click();
    pinButton()!.click();
    flushSync();
    document.body.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    flushSync();
    expect(isPinned()).toBe(true);
    expect(pill().getAttribute('aria-expanded')).toBe('true');
  });

  it('预览不让位，点击展开才留白，固定不改变留白，收起后归零', async () => {
    const panelHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(96);
    try {
      longHold();
      expect(pinButton()).not.toBeNull();
      vi.useRealTimers();
      expect(heightChanged).not.toHaveBeenCalled();
      pointer(pill(), 'pointerup');
      click(); // 吞掉长按后的补发点击。

      click();
      await vi.waitFor(() => expect(heightChanged).toHaveBeenLastCalledWith(96));
      const panel = pinButton()!.closest('div.absolute.inset-x-0.z-50')!;
      const resize = resizeCallbacks.get(panel)!;
      const reportHeight = (height: number) => {
        panelHeight.mockReturnValue(height);
        flushSync(() => resize([{ target: panel } as ResizeObserverEntry], {} as ResizeObserver));
        expect(heightChanged).toHaveBeenLastCalledWith(height);
      };
      reportHeight(62);
      reportHeight(96);
      heightChanged.mockClear();
      pinButton()!.click();
      flushSync();
      expect(isPinned()).toBe(true);
      expect(heightChanged).not.toHaveBeenCalled();

      click();
      expect(heightChanged).not.toHaveBeenCalled();
      reportHeight(34);
      // 退场事件由做裁剪动画的玻璃表面派发，不是用于测量高度的外层。
      const surface = panel.querySelector('.rounded-popover')!;
      flushSync(() => surface.dispatchEvent(new Event('outroend')));
      expect(heightChanged).toHaveBeenLastCalledWith(0);
    } finally {
      panelHeight.mockRestore();
    }
  });

  it('Escape 收起临时展开的面板', () => {
    click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('false');
  });
});

describe('子代理胶囊', () => {
  function subagent(threadId: string, running: boolean): SubagentNode {
    return {
      threadId,
      label: threadId,
      status: running ? 'running' : 'completed',
      startedAtMs: null,
      children: [],
    };
  }

  it('空闲和运行时机器人与占位都保持 16px，运行时只叠加运行弧', async () => {
    await unmount(component);
    const nodes = fromStore(writable([subagent('ui-check', false)]));
    component = mount(TaskTrack, {
      target: host,
      props: {
        threadId: 'root',
        plan: null,
        get subagents() {
          return {
            root: { threadId: 'root', label: '主任务' },
            currentThreadId: 'root',
            nodes: nodes.current,
          };
        },
        tasks: [],
        onCleanBackgroundTasks: vi.fn(),
        onStopBackgroundTask: vi.fn(),
      },
    });
    flushSync();

    const robotIcon = () => pill().querySelector<HTMLElement>('span[style*="subagent-robot"]');
    const robot = robotIcon();
    const slot = robot?.parentElement;
    expect(slot?.classList.contains('size-4')).toBe(true);
    expect(robot?.style.width).toBe('16px');
    expect(pill().querySelector('circle[stroke-dasharray]')).toBeNull();

    nodes.current = [subagent('ui-check', true)];
    flushSync();
    expect(robotIcon()).toBe(robot);
    expect(robotIcon()?.parentElement).toBe(slot);
    expect(robot?.style.width).toBe('16px');
    const ring = slot?.querySelector('svg:has(circle[stroke-dasharray])');
    expect(ring?.classList.contains('size-5')).toBe(true);
  });

  it('显示运行中计数，点开面板后选择子代理会跳转并收起面板', async () => {
    await unmount(component);
    const open = vi.fn();
    component = mount(TaskTrack, {
      target: host,
      props: {
        threadId: 'root',
        plan: null,
        subagents: {
          root: { threadId: 'root', label: '主任务' },
          currentThreadId: 'root',
          nodes: [subagent('ui-check', true), subagent('mobile-check', false)],
        },
        tasks: [],
        onOpenThread: open,
        onCleanBackgroundTasks: vi.fn(),
        onStopBackgroundTask: vi.fn(),
      },
    });
    flushSync();

    expect(pillText()).toBe('1/2 ui-check');
    expect(pill().title).toBe('2 subagents, 1 running');
    const iconSlot = pill().querySelector('[aria-hidden="true"].size-4')!;
    const badge = pill().querySelector('.tabular-nums')!;
    expect(iconSlot.querySelector('span[style*="subagent-robot"]')).not.toBeNull();
    click();
    expect(pill().querySelector('[aria-hidden="true"].size-4')).toBe(iconSlot);
    expect(iconSlot.querySelector('svg.lucide-chevron-down')).not.toBeNull();
    expect(pill().querySelector('.tabular-nums')).toBe(badge);
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    const titleGroup = pinButton()?.closest('header')?.querySelector('.text-text-secondary');
    expect(titleGroup?.querySelector('.truncate')?.textContent?.trim()).toBe(m.chat_header_subagent_tree());
    expect(titleGroup?.querySelector('span[style*="subagent-robot"]')).not.toBeNull();
    // 主会话里不重复显示「返回主会话」这一行。
    expect(host.textContent).not.toContain(m.chat_header_main_thread());
    const row = Array.from(host.querySelectorAll<HTMLButtonElement>('li button')).find((button) =>
      button.textContent?.includes('mobile-check'),
    )!;
    expect(row.querySelector('.text-success[title] .lucide-circle-check')).not.toBeNull();
    expect(row.querySelector('.text-text-primary')?.textContent?.trim()).toBe('mobile-check');
    row.click();
    flushSync();
    expect(open).toHaveBeenCalledWith('mobile-check');
    expect(pill().getAttribute('aria-expanded')).toBe('false');
  });

  it('只带当前子代理的名字，没有活跃子代理时只保留徽标', async () => {
    function mountSubagents(nodes: ReturnType<typeof subagent>[]) {
      component = mount(TaskTrack, {
        target: host,
        props: {
          threadId: 'root',
          plan: null,
          subagents: {
            root: { threadId: 'root', label: '主任务' },
            currentThreadId: 'root',
            nodes,
          },
          tasks: [],
          onCleanBackgroundTasks: vi.fn(),
          onStopBackgroundTask: vi.fn(),
        },
      });
      flushSync();
    }

    await unmount(component);
    mountSubagents([subagent('ui-check', true), subagent('mobile-check', false)]);
    expect(pillText()).toBe('1/2 ui-check');

    await unmount(component);
    mountSubagents([subagent('ui-check', false), subagent('mobile-check', false)]);
    expect(pillText()).toBe('2');
  });
});

describe('后台终端胶囊', () => {
  it('多个后台终端合并为一个胶囊，先显示标题和停止按钮，再进入单个终端的输出详情', async () => {
    await unmount(component);
    component = mount(TaskTrack, {
      target: host,
      props: {
        threadId: 'root',
        plan: null,
        tasks: [
          { id: 'dev', command: 'npm run dev', output: 'ready' },
          { id: 'test', command: 'npm test -- --watch', output: null },
          { id: 'tail', command: 'tail -f app.log', output: 'log' },
        ],
        onCleanBackgroundTasks: vi.fn(),
        onStopBackgroundTask: vi.fn(),
      },
    });
    flushSync();

    expect(host.querySelectorAll('.task-pill-track button')).toHaveLength(1);
    expect(pillText()).toBe('3 tail -f app.log');
    expect(pill().title).toBe(m.chat_task_terminals({ count: 3 }));
    click();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    for (const command of ['npm run dev', 'npm test -- --watch', 'tail -f app.log']) {
      expect(panelText()).toContain(command);
    }
    expect(host.querySelector('[data-tool-detail-scroll]')).toBeNull();
    expect(host.textContent).not.toContain('ready');
    const listHeaderClasses = host.querySelector('header')?.className;
    expect(listHeaderClasses).toBeTruthy();

    function namedButton(name: string) {
      return Array.from(host.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === name || button.getAttribute('aria-label') === name,
      )!;
    }

    const commandButton = namedButton('npm run dev');
    expect(commandButton.classList.contains(TERMINAL_ROW_BLOCK_PADDING_CLASS)).toBe(true);
    const firstTerminal = commandButton.closest('li')!;
    expect(firstTerminal.parentElement?.previousElementSibling?.tagName).toBe('HEADER');
    expect(firstTerminal.parentElement?.classList.contains('py-1')).toBe(false);
    expect(firstTerminal.nextElementSibling?.className).toContain(AGENT_EVENT_DETAIL_DIVIDER_CLASS);
    commandButton.click();
    flushSync();
    expect(host.querySelector('header')?.className).toBe(listHeaderClasses);
    const viewports = [...host.querySelectorAll<HTMLElement>('[data-tool-detail-scroll]')];
    expect(viewports.map((node) => node.style.getPropertyValue('--tool-detail-lines')))
      .toEqual(['10', '10']);
    const commandDetail = host.querySelector(`[role="group"][aria-label="${m.chat_terminal_command()}"]`);
    expect(commandDetail?.classList.contains(TERMINAL_ROW_BLOCK_PADDING_CLASS)).toBe(true);
    expect(commandDetail?.nextElementSibling?.className).toContain(AGENT_EVENT_DETAIL_DIVIDER_CLASS);
    expect(host.textContent).toContain('ready');
    expect(panelText()).not.toContain('tail -f app.log');
    expect(host.querySelectorAll('copy-button')).toHaveLength(2);
    expect(namedButton(m.chat_task_background_stop_title()).textContent?.trim())
      .toBe(m.chat_task_background_stop());

    const back = namedButton(m.chat_task_terminal_back());
    expect(back.textContent?.trim()).toBe(m.chat_task_terminal_back_label());
    back.click();
    flushSync();
    expect(host.querySelector('[data-tool-detail-scroll]')).toBeNull();
    expect(panelText()).toContain('tail -f app.log');
  });
});
