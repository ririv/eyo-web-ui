// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { describe, expect, it, vi } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import CapabilityCloud from './CapabilityCloud.svelte';
import StartupScreen, { type StartupScreenState } from './StartupScreen.svelte';

function emitTouchBoundary(chip: HTMLElement, type: 'pointerenter' | 'pointerleave') {
  const event = new Event(type);
  Object.defineProperty(event, 'pointerType', { value: 'touch' });
  flushSync(() => chip.dispatchEvent(event));
}

describe('启动界面', () => {
  it('加载、失败与重试只更新同一个底部状态组件', async () => {
    const store = writable<StartupScreenState>({ type: 'loading', message: 'starting' });
    const state = fromStore(store);
    const host = document.createElement('div');
    document.body.append(host);
    const instance = mount(StartupScreen, {
      target: host,
      props: {
        get state() {
          return state.current;
        },
      },
    });
    flushSync();
    const visual = host.querySelector('[data-startup-visual]');
    const cloud = visual?.querySelector('.startup-cloud');
    const status = host.querySelector<HTMLElement>('[data-startup-status]');
    const statusLine = status?.querySelector('[data-startup-status-line]');
    const statusLineStyle = statusLine?.className;
    try {
      expect(visual?.parentElement).toBe(status?.parentElement);
      expect(visual?.classList.contains('inset-0')).toBe(true);
      expect(status?.dataset.startupPhase).toBe('loading');
      expect(status?.classList.contains('bottom-0')).toBe(true);
      for (const next of [
        { type: 'failed', retry: 'idle', onRetry: vi.fn() },
        { type: 'loading', message: 'retrying' },
        { type: 'failed', retry: 'failed', onRetry: vi.fn() },
      ] satisfies StartupScreenState[]) {
        flushSync(() => store.set(next));
        expect(host.querySelector('[data-startup-visual]')).toBe(visual);
        expect(visual?.querySelector('.startup-cloud')).toBe(cloud);
        expect(host.querySelector('[data-startup-status]')).toBe(status);
        expect(status?.querySelector('[data-startup-status-line]')).toBe(statusLine);
        expect(statusLine?.className).toBe(statusLineStyle);
        expect(status?.classList.contains('absolute')).toBe(true);
        expect(status?.classList.contains('bottom-0')).toBe(true);
        expect(status?.dataset.startupPhase).toBe(next.type);
        expect(status?.classList.contains('inset-y-0')).toBe(false);
      }
    } finally {
      await unmount(instance);
      host.remove();
    }
  });

  async function withScreen(state: StartupScreenState, check: (host: HTMLElement) => void) {
    const host = document.createElement('div');
    document.body.append(host);
    const instance = mount(StartupScreen, { target: host, props: { state } });
    flushSync();
    try {
      check(host);
    } finally {
      await unmount(instance);
      host.remove();
    }
  }

  it('手指触碰装饰词条会放大亮起，离开后恢复，不触发点击动作', async () => {
    await withScreen({ type: 'loading', message: 'starting' }, (host) => {
      const chip = host.querySelector<HTMLElement>('.startup-cloud .cloud-chip')!;
      expect(chip.tagName).toBe('SPAN');
      expect(chip.classList.contains('scale-110')).toBe(false);
      emitTouchBoundary(chip, 'pointerenter');
      expect(chip.classList.contains('scale-110')).toBe(true);
      expect(chip.style.opacity).toBe('0.95');
      emitTouchBoundary(chip, 'pointerleave');
      expect(chip.classList.contains('scale-110')).toBe(false);
      expect(host.querySelector('[data-startup-status]')?.textContent).toContain('starting');
    });
  });

  it('按钮词条也响应触摸，松手后不因点击焦点而停驻，键盘聚焦仍有反馈', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const onSelect = vi.fn();
    const instance = mount(CapabilityCloud, {
      target: host,
      props: { labels: ['写邮件'], tone: 'neutral', onSelect },
    });
    try {
      flushSync();
      const chip = host.querySelector('button')!;
      const focusVisible = vi.spyOn(chip, 'matches').mockReturnValue(false);
      emitTouchBoundary(chip, 'pointerenter');
      expect(chip.classList.contains('scale-110')).toBe(true);
      expect(onSelect).not.toHaveBeenCalled();
      flushSync(() => chip.focus());
      emitTouchBoundary(chip, 'pointerleave');
      flushSync(() => chip.click());
      expect(onSelect).toHaveBeenCalledExactlyOnceWith(0);
      expect(chip.classList.contains('scale-110')).toBe(false);

      flushSync(() => chip.blur());
      focusVisible.mockReturnValue(true);
      flushSync(() => chip.focus());
      expect(chip.classList.contains('scale-110')).toBe(true);
      flushSync(() => chip.blur());
      expect(chip.classList.contains('scale-110')).toBe(false);
    } finally {
      await unmount(instance);
      host.remove();
    }
  });

  it('后端启动失败时点提示文字也能重试，不显示正在启动', async () => {
    const onRetry = vi.fn();
    await withScreen({ type: 'failed', retry: 'idle', onRetry }, (host) => {
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(
        m.connection_backend_startup_failed(),
      );
      expect(host.querySelector('[role="status"]')).toBeNull();
      const retry = host.querySelector('button');
      expect(retry?.title).toBe(m.connection_backend_startup_retry());
      const failureLabel = retry?.querySelector<HTMLElement>('span[aria-hidden="true"]');
      expect(failureLabel?.textContent).toBe(m.connection_backend_startup_failed());
      failureLabel?.click();
      expect(onRetry).toHaveBeenCalledOnce();
    });
  });

  it('正在请求重试时不能重复点击', async () => {
    const onRetry = vi.fn();
    await withScreen({ type: 'failed', retry: 'pending', onRetry }, (host) => {
      const button = host.querySelector('button');
      expect(button?.disabled).toBe(true);
      button?.click();
      expect(onRetry).not.toHaveBeenCalled();
    });
  });

  it('界面初始化异常不会被显示为本地服务失败', async () => {
    const onRetry = vi.fn();
    await withScreen({ type: 'frontendFailed', onRetry }, (host) => {
      const label = host.querySelector('[role="alert"]')?.textContent;
      expect(label).toBe(m.connection_frontend_startup_failed());
      expect(label).not.toContain(m.connection_backend_startup_failed());
      host.querySelector('button')?.click();
      expect(onRetry).toHaveBeenCalledOnce();
    });
  });
});
