// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { NEUTRAL_PILL_BADGE_SURFACE_CLASS } from '@ririv/shared-kit-svelte';
import { ExecStatus } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';
import CollabToolEventView from './CollabToolEventView.svelte';

it.each([
  { model: 'gpt-5.4', reasoningEffort: 'high' },
  { model: 'gpt-5.4', reasoningEffort: null },
  { model: null, reasoningEffort: 'high' },
  { model: null, reasoningEffort: null },
])('子 Agent 展开详情只为实际存在的模型与强度绘制徽章', async ({ model, reasoningEffort }) => {
  const target = document.body.appendChild(document.createElement('div'));
  const onToggle = vi.fn();
  const onOpenThread = vi.fn();
  const component = mount(CollabToolEventView, {
    target,
    props: {
      data: {
        id: 'spawn', kind: 'activity', status: ExecStatus.Success, activity: 'started',
        agentThreadId: 'subagent', agentName: '界面检查', agentPath: '/root/ui', model, reasoningEffort,
        modelProviderIcon: model ? { type: 'image', src: '/mock-provider.svg' } : undefined,
      },
      expanded: true,
      lineClass: '',
      onToggle,
      onOpenThread,
    },
  });
  try {
    flushSync();
    expect(target.textContent).not.toContain('/root/ui');
    const row = target.querySelector('[data-subagent-config]');
    const labels = [
      ...(model ? [model] : []),
      ...(reasoningEffort ? [reasoningEffort] : []),
    ];
    expect(Boolean(row)).toBe(labels.length > 0);
    const header = target.querySelector('button')!;
    expect(header.getAttribute('aria-expanded')).toBe(labels.length ? 'true' : null);
    header.click();
    if (labels.length > 0) {
      expect(onToggle).toHaveBeenCalledOnce();
      expect(onOpenThread).not.toHaveBeenCalled();
      target.querySelector<HTMLElement>('[data-open-agent]')!.click();
    } else {
      expect(onToggle).not.toHaveBeenCalled();
    }
    expect(onOpenThread).toHaveBeenCalledExactlyOnceWith('subagent');
    expect(Array.from(row?.children ?? [], (badge) =>
      Array.from(badge.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join('').trim(),
    )).toEqual(labels);
    if (reasoningEffort) {
      expect(row?.querySelector('.sr-only')?.textContent).toContain(m.msg_agent_reasoning_effort());
    }
    expect(Array.from(row?.children ?? [], (badge) => badge.className)).toEqual(
      labels.map(() => `inline-flex items-center justify-center ${NEUTRAL_PILL_BADGE_SURFACE_CLASS} max-w-full gap-1 text-xs font-medium`),
    );
    expect(Boolean(row?.querySelector('img[src="/mock-provider.svg"]'))).toBe(Boolean(model));
    expect(Boolean(row?.querySelector('svg.lucide-gauge'))).toBe(Boolean(reasoningEffort));
  } finally {
    await unmount(component);
    target.remove();
  }
});
