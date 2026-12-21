// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { ReasoningEffort } from '@ririv/codex-api-adapter';
import ReasoningEffortSlider from './ReasoningEffortSlider.svelte';
import * as m from '$lib/paraglide/messages.js';

it.each(['inline', 'full'] as const)('%s 滑杆保留已走过的圆点，当前档位由滑块表示', async (presentation) => {
  const target = document.createElement('div');
  const component = mount(ReasoningEffortSlider, {
    target,
    props: {
      presentation, options: ['low', 'medium', 'high', 'xhigh'], value: 'high', onCommit: vi.fn(),
    },
  });
  flushSync();
  try {
    const tick = (option: string) => target.querySelector(`[data-effort-tick="${option}"]`);
    expect(tick('low')?.classList.contains('bg-white')).toBe(true);
    expect(tick('medium')?.classList.contains('bg-white')).toBe(true);
    expect(tick('low')?.className).not.toContain('ring-');
    expect(tick('high')?.classList.contains('bg-transparent')).toBe(true);
    expect(tick('xhigh')?.classList.contains('bg-text-muted/50')).toBe(true);
    expect(Boolean(target.querySelector('[data-effort-label-sizer]'))).toBe(presentation === 'full');
    expect(target.querySelector('span.text-text-tertiary')?.textContent?.trim()).toBe(
      presentation === 'inline' ? m.model_selector_reasoning_short() : m.model_selector_reasoning(),
    );
  } finally {
    await unmount(component);
  }
});

it('窄屏滑杆在标题右侧展示当前档位和默认标记', async () => {
  const target = document.createElement('div');
  const component = mount(ReasoningEffortSlider, {
    target,
    props: {
      presentation: 'inline', options: ['low', 'medium', 'high'], value: 'medium', defaultEffort: 'medium', onCommit: vi.fn(),
    },
  });
  flushSync();
  try {
    const status = target.querySelector('[data-current-effort]')?.parentElement;
    const header = status?.parentElement;
    expect(header?.firstElementChild?.textContent).toBe(m.model_selector_reasoning_short());
    expect(header?.nextElementSibling?.querySelector('input[type="range"]')).not.toBeNull();
    expect(status?.querySelector('svg')).toBeNull();
    const badge = [...(status?.children ?? [])].find((child) => child.textContent === m.model_selector_default());
    expect(badge).toBeDefined();
    expect(badge?.classList.contains('invisible')).toBe(false);
    const slider = target.querySelector<HTMLInputElement>('input[type="range"]')!;
    slider.value = '2';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(badge?.classList.contains('invisible')).toBe(true);
  } finally {
    await unmount(component);
  }
});

it('标题右侧仪表随拖动草稿更新，松手前不提交配置', async () => {
  const target = document.createElement('div');
  const onCommit = vi.fn();
  const component = mount(ReasoningEffortSlider, {
    target,
    props: {
      options: ['none', 'low', 'high', 'max'],
      value: 'high',
      onCommit,
    },
  });
  flushSync();
  const needle = () => target.querySelector('line[stroke-width="1.5"]')!;
  try {
    const headerValue = target.querySelector('[role="img"]')!;
    expect(headerValue.textContent?.trim()).toBe('');
    expect(headerValue.getAttribute('aria-label')).toBe(m.reasoning_effort_high());
    expect(Number(needle().getAttribute('x2'))).toBeGreaterThan(10);
    const slider = target.querySelector<HTMLInputElement>('input[type="range"]')!;
    slider.value = '0';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(headerValue.getAttribute('aria-label')).toBe(m.reasoning_effort_none());
    await vi.waitFor(() => {
      flushSync();
      expect(Number(needle().getAttribute('x2'))).toBeCloseTo(6.2);
      expect(Number(needle().getAttribute('y2'))).toBeCloseTo(14);
    });
    expect(onCommit).not.toHaveBeenCalled();
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('none');
  } finally {
    await unmount(component);
  }
});

it('未指定强度时标题显示无指针仪表，不把未知状态画成 none', async () => {
  const target = document.createElement('div');
  const onCommit = vi.fn();
  const component = mount(ReasoningEffortSlider, {
    target,
    props: {
      options: ['none', 'low', 'high'],
      value: null,
      onCommit,
    },
  });
  flushSync();
  try {
    expect(target.querySelector('svg')).not.toBeNull();
    expect(target.querySelector('line[stroke-width="1.5"]')).toBeNull();
    const slider = target.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(slider).not.toBeNull();
    expect(slider.getAttribute('aria-valuetext')).toBe(m.model_selector_reasoning_unset());
    slider.click();
    flushSync();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('none');
  } finally {
    await unmount(component);
  }
});

it.each(['applied', 'rejected'] as const)(
  '异步提交 %s：确认前不回跳、不变淡且不可重复操作',
  async (outcome) => {
    const target = document.createElement('div');
    const state = new SvelteMap<
      string,
      { value: ReasoningEffort; interaction: 'ready' | 'saving' }
    >([['current', { value: 'low', interaction: 'ready' }]]);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => (finish = resolve));
    const onCommit = vi.fn(async () => {
      state.set('current', { value: 'low', interaction: 'saving' });
      await pending;
      // 调用方已经处理提交结果；失败不改确认值，只解除提交锁。
      state.set('current', { value: outcome === 'applied' ? 'high' : 'low', interaction: 'ready' });
    });
    const component = mount(ReasoningEffortSlider, {
      target,
      props: {
        options: ['none', 'low', 'high'],
        get value() {
          return state.get('current')!.value;
        },
        get interaction() {
          return state.get('current')!.interaction;
        },
        onCommit,
      },
    });
    flushSync();
    try {
      const slider = target.querySelector<HTMLInputElement>('input[type="range"]')!;
      slider.value = '2';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
      expect(slider.value).toBe('2');
      expect(slider.getAttribute('aria-valuetext')).toBe(m.reasoning_effort_high());
      expect(slider.disabled).toBe(true);
      expect(slider.getAttribute('aria-busy')).toBe('true');
      expect(slider.parentElement!.classList.contains('opacity-50')).toBe(false);
      expect((slider.parentElement!.lastElementChild as HTMLElement).style.left).toBe('100%');
      expect(onCommit).toHaveBeenCalledOnce();
      finish();
      await vi.waitFor(() => {
        flushSync();
        expect(slider.disabled).toBe(false);
        expect(slider.value).toBe(outcome === 'applied' ? '2' : '1');
      });
      expect(slider.getAttribute('aria-valuetext')).toBe(
        outcome === 'applied' ? m.reasoning_effort_high() : m.reasoning_effort_low(),
      );
      expect(slider.value).toBe(outcome === 'applied' ? '2' : '1');
      expect(slider.disabled).toBe(false);
    } finally {
      finish();
      await unmount(component);
    }
  },
);

it('档位文字由不可见占位行撑开宽度，首尾文字贴齐两端不溢出', async () => {
  const target = document.createElement('div');
  const options: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh'];
  const component = mount(ReasoningEffortSlider, {
    target,
    props: { options, value: 'medium', onCommit: vi.fn() },
  });
  flushSync();
  try {
    const sizer = target.querySelector<HTMLElement>('[data-effort-label-sizer]')!;
    expect(sizer.getAttribute('aria-hidden')).toBe('true');
    expect(sizer.classList.contains('absolute')).toBe(false);
    expect(sizer.children).toHaveLength(options.length);
    const labels = Array.from(sizer.parentElement!.querySelectorAll<HTMLElement>(':scope > span'));
    expect(labels).toHaveLength(options.length);
    expect(labels[0].className).not.toMatch(/-translate-x-/);
    expect(labels.at(-1)!.classList.contains('-translate-x-full')).toBe(true);
    expect(labels[1].classList.contains('-translate-x-1/2')).toBe(true);
  } finally {
    await unmount(component);
  }
});
