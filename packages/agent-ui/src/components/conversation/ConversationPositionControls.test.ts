// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import type { AgentTurnRunningStatus } from '../turn/agentTurnRunningStatus.js';
import ConversationPositionControls from './ConversationPositionControls.svelte';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  host.remove();
  vi.unstubAllGlobals();
});

describe('ConversationPositionControls', () => {
  it('编辑时显式提供定位与回到底部两个操作', () => {
    const onLocateHistoryEdit = vi.fn();
    const onScrollToBottom = vi.fn();
    component = mount(ConversationPositionControls, {
      target: host,
      props: {
        showHistoryEditLocator: true,
        historyEditLocatorLabel: '定位正在编辑的消息',
        onLocateHistoryEdit,
        showScrollToBottom: true,
        scrollToBottomLabel: '回到底部',
        onScrollToBottom,
      },
    });
    flushSync();

    const locateButton = host.querySelector<HTMLButtonElement>(
      'button[aria-label="定位正在编辑的消息"]',
    );
    const bottomButton = host.querySelector<HTMLButtonElement>('button[aria-label="回到底部"]');
    if (!locateButton || !bottomButton) throw new Error('没有找到会话定位按钮');

    expect(bottomButton.classList.contains('touch-target')).toBe(true);
    expect(bottomButton.style.getPropertyValue('--touch-target-size')).toBe('46px');
    expect(locateButton.classList.contains('touch-target')).toBe(false);

    const pointer = (type: string, clientY: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: 10, clientY });
      Object.defineProperties(event, {
        pointerId: { value: 1 },
        pointerType: { value: 'touch' },
        isPrimary: { value: true },
      });
      return event;
    };
    bottomButton.dispatchEvent(pointer('pointerdown', 10));
    expect(bottomButton.hasAttribute('data-foreground-pressed')).toBe(true);
    expect(onScrollToBottom).not.toHaveBeenCalled();
    bottomButton.dispatchEvent(pointer('pointermove', 30));
    expect(bottomButton.hasAttribute('data-foreground-pressed')).toBe(false);

    locateButton.click();
    bottomButton.click();
    expect(onLocateHistoryEdit).toHaveBeenCalledOnce();
    expect(onScrollToBottom).toHaveBeenCalledOnce();
  });

  it('位于底部时仍保留编辑消息定位入口', () => {
    component = mount(ConversationPositionControls, {
      target: host,
      props: {
        showHistoryEditLocator: true,
        historyEditLocatorLabel: '定位正在编辑的消息',
        onLocateHistoryEdit: vi.fn(),
        showScrollToBottom: false,
        runningStatus: { type: 'processing', title: null },
        scrollToBottomLabel: '回到底部',
        onScrollToBottom: vi.fn(),
      },
    });
    flushSync();

    const locateButton = host.querySelector('button[aria-label="定位正在编辑的消息"]');
    expect(locateButton).not.toBeNull();
    expect(host.querySelector('button[aria-label="回到底部"]')).toBeNull();
    expect(locateButton?.nextElementSibling?.getAttribute('aria-hidden')).toBe('true');
  });

  it('运行、重连、空闲共用同一个可点击按钮，状态只改变图标和辅助说明', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const status = fromStore(writable<AgentTurnRunningStatus | null>(null));
    const onScrollToBottom = vi.fn();
    component = mount(ConversationPositionControls, {
      target: host,
      props: {
        historyEditLocatorLabel: '定位正在编辑的消息',
        onLocateHistoryEdit: vi.fn(),
        showScrollToBottom: true,
        scrollToBottomLabel: '回到底部',
        onScrollToBottom,
        get runningStatus() { return status.current; },
      },
    });
    const getButton = () => host.querySelector<HTMLButtonElement>('button[aria-label="回到底部"]');
    const button = getButton()!;
    const description = () => document.getElementById(button.getAttribute('aria-describedby')!)?.textContent;
    const arrow = button.querySelector('.lucide-arrow-down');
    expect(arrow).not.toBeNull();
    flushSync(() => { status.current = { type: 'processing', title: '检查文件' }; });
    expect(getButton()).toBe(button);
    const processing = button.querySelector('.processing-icon');
    expect(processing).not.toBeNull();
    expect(processing).not.toBe(arrow);
    expect(description()).toBe('检查文件');
    flushSync(() => { status.current = { type: 'retrying', message: '正在重连' }; });
    expect(getButton()).toBe(button);
    const retrying = button.querySelector('.retry-wifi-icon');
    expect(retrying).not.toBeNull();
    expect(retrying).not.toBe(processing);
    expect(description()).toBe('正在重连');
    button.click();
    expect(onScrollToBottom).toHaveBeenCalledOnce();
    flushSync(() => { status.current = null; });
    expect(getButton()).toBe(button);
    expect(button.querySelector('.lucide-arrow-down')).not.toBeNull();
    expect(button.hasAttribute('aria-describedby')).toBe(false);
  });
});
