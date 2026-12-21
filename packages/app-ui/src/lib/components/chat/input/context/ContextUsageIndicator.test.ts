// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import type { ConversationTokenUsage } from '@ririv/codex-api-adapter';
import type { NativeControlPublisher } from '$lib/bridge/nativeEditor.svelte';
import * as m from '$lib/paraglide/messages.js';
import ContextUsageIndicator from './ContextUsageIndicator.svelte';
import { mockTokenUsage } from '$lib/bridge/mock/turns/tokenUsage';

const usage: ConversationTokenUsage = {
  modelContextWindow: 128_000,
  last: {
    totalTokens: 96_000,
    inputTokens: 82_000,
    cachedInputTokens: 18_000,
    cacheWriteInputTokens: 3_000,
    outputTokens: 14_000,
    reasoningOutputTokens: 2_000,
  },
  total: {
    totalTokens: 300_000,
    inputTokens: 250_000,
    cachedInputTokens: 75_000,
    cacheWriteInputTokens: 8_000,
    outputTokens: 50_000,
    reasoningOutputTokens: 6_000,
  },
};

it.each([
  [0, 32_000, 'text-accent/75', 0],
  [26_400, 32_000, 'text-accent/75', 72],
  [28_000, 32_000, 'text-warning', 80],
  [29_000, 32_000, 'text-warning', 85],
  [30_000, 32_000, 'text-danger', 90],
  [32_000, 32_000, 'text-danger', 100],
  [28_000, null, null, null],
] as const)(
  '进度随用量增加，只有展开后的进度条按余量预警：已用 %s、窗口 %s',
  async (totalTokens, modelContextWindow, barColor, percent) => {
    const usage = {
      totalTokens,
      inputTokens: totalTokens,
      cachedInputTokens: 0,
      cacheWriteInputTokens: 0,
      outputTokens: 0,
      reasoningOutputTokens: 0,
    };
    const target = document.body.appendChild(document.createElement('div'));
    const component = mount(ContextUsageIndicator, {
      target,
      props: { tokenUsage: { total: usage, last: usage, modelContextWindow } },
    });
    try {
      const button = target.querySelector('button')!;
      const indicator = button.querySelector('svg circle:last-child')!;
      expect(button.classList.contains('text-text-secondary')).toBe(true);
      expect([...indicator.classList].filter((name) => name.startsWith('text-'))).toEqual([]);
      expect(indicator.getAttribute(percent === null ? 'fill' : 'stroke')).toBe('currentColor');
      button.click();
      await tick();
      const meter = target.querySelector('[role="meter"]');
      if (percent === null) {
        expect(meter).toBeNull();
      } else {
        expect(meter?.getAttribute('aria-label')).toBe(m.context_usage_used_tokens());
        expect(meter?.getAttribute('aria-valuenow')).toBe(String(percent));
        expect(meter?.querySelector('.text-text-primary')?.textContent).toBe(`${percent}%`);
        const fill = meter?.querySelector<HTMLElement>('.bg-current');
        expect(fill?.style.width).toBe(`${percent}%`);
        expect(fill?.classList.contains(barColor!)).toBe(true);
      }
    } finally {
      await unmount(component);
      target.remove();
    }
  },
);

it.each([128_000, null])('区分最近一次用量与会话累计：窗口 %s', async (modelContextWindow) => {
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ContextUsageIndicator, {
    target,
    props: {
      tokenUsage: { ...usage, modelContextWindow },
    },
  });
  try {
    target.querySelector('button')!.click();
    await tick();

    const rows = new Map(
      [...target.querySelectorAll('dt')].map((label) => [
        label.textContent,
        label.nextElementSibling?.textContent,
      ]),
    );
    expect(
      rows.get(modelContextWindow ? m.context_usage_used_limit() : m.context_usage_used_tokens()),
    ).toBe(modelContextWindow ? '96K / 128K' : '96K');
    expect(target.querySelector('[role="meter"]')?.getAttribute('aria-valuetext')).toBe(
      modelContextWindow ? m.context_usage_used_percent({ percent: 72 }) : undefined,
    );
    expect(rows.get(m.context_usage_input())).toBe('82K');
    expect(rows.get(m.context_usage_output())).toBe('14K');
    expect(rows.get(m.context_usage_cache_hit())).toBe('18K');
    expect(rows.get(m.context_usage_cache_write())).toBe('3K');
    expect(rows.get(m.context_usage_reasoning())).toBe('2K');
    expect(rows.get(m.context_usage_cumulative())).toBe('300K');
    expect(target.textContent).toContain(m.context_usage_latest_request());
    expect([...rows.keys()].indexOf(m.context_usage_reasoning())).toBe([...rows.keys()].indexOf(m.context_usage_output()) + 1);
    expect(target.textContent).not.toContain('12K');
    if (!modelContextWindow) expect(target.textContent).toContain(m.context_usage_window_unknown());
  } finally {
    await unmount(view);
    target.remove();
  }
});

it.each(['withoutBreakdown', 'contextTotalOnly'] as const)(
  '不会把缺项或只有总量的快照当成实测零：%s', async (preset) => {
    const target = document.body.appendChild(document.createElement('div'));
    const view = mount(ContextUsageIndicator, {
      target,
      props: { tokenUsage: mockTokenUsage(preset) },
    });
    try {
      target.querySelector('button')!.click();
      await tick();
      const rows = new Map([...target.querySelectorAll('dt')].map((label) => [
        label.textContent, label.nextElementSibling?.textContent,
      ]));
      expect(rows.get(m.context_usage_used_limit())).toBe('96K / 128K');
      expect(rows.get(m.context_usage_cumulative())).toBe('300K');
      if (preset === 'withoutBreakdown') {
        expect(rows.get(m.context_usage_output())).toBe('14K');
        expect(rows.get(m.context_usage_cache_write())).toBe(m.context_usage_detail_unavailable());
        expect(rows.get(m.context_usage_reasoning())).toBe(m.context_usage_detail_unavailable());
      } else {
        expect(target.textContent).toContain(m.context_usage_total_only());
        expect(rows.has(m.context_usage_output())).toBe(false);
        expect(rows.has(m.context_usage_cache_write())).toBe(false);
        expect(rows.has(m.context_usage_reasoning())).toBe(false);
      }
    } finally {
      await unmount(view);
      target.remove();
    }
  },
);

it('原生菜单使用同一份最近用量和会话累计，不挂载第二个按钮', async () => {
  const target = document.createElement('div');
  const publish = vi.fn<NativeControlPublisher>();
  const view = mount(ContextUsageIndicator, {
    target,
    props: { tokenUsage: usage, presentation: { type: 'native', publish } },
  });
  try {
    flushSync();
    expect(target.querySelector('button')).toBeNull();
    const menu = publish.mock.lastCall?.[0];
    expect(menu).toMatchObject({
      type: 'menu',
      enabled: true,
      items: expect.arrayContaining([
        { type: 'info', id: 'tokens', label: `${m.context_usage_used_limit()}: 96K / 128K` },
        {
          type: 'info',
          id: 'used',
          label: m.context_usage_used_percent({ percent: 72 }),
          meter: { usedPercent: 72, tone: 'accent' },
        },
        { type: 'info', id: 'input', label: `${m.context_usage_input()}: 82K` },
        { type: 'info', id: 'cache-hit', label: `${m.context_usage_cache_hit()}: 18K` },
        { type: 'info', id: 'cache-write', label: `${m.context_usage_cache_write()}: 3K` },
        { type: 'info', id: 'cumulative', label: `${m.context_usage_cumulative()}: 300K` },
      ]),
    });
    if (menu?.type !== 'menu') throw new Error('预期发布原生菜单');
    expect(menu.items[0]?.id).toBe('used');
    expect(menu.items.map(({ label }) => label).join(' ')).not.toContain('12K');
  } finally {
    await unmount(view);
  }
});

it('抽屉复用用量明细，压缩前先关闭抽屉', async () => {
  const target = document.body.appendChild(document.createElement('div'));
  const onClose = vi.fn();
  const onCompact = vi.fn(() => expect(onClose).toHaveBeenCalledOnce());
  const view = mount(ContextUsageIndicator, {
    target,
    props: { tokenUsage: usage, presentation: { type: 'sheet', open: true, onClose }, onCompact },
  });
  try {
    await tick();
    const sheet = document.body.querySelector('[role="dialog"]');
    expect(sheet?.getAttribute('aria-label')).toBe(m.context_usage_title());
    expect(sheet?.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')).toBe('72');
    expect(target.querySelector('button')).toBeNull();
    sheet?.querySelector<HTMLButtonElement>(`button[title="${m.context_usage_compact()}"]`)?.click();
    expect(onCompact).toHaveBeenCalledOnce();
  } finally {
    await unmount(view);
    target.remove();
  }
});
