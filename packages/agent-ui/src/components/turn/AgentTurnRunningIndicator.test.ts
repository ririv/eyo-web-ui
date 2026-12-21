// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import AgentTurnRunningIndicator from './AgentTurnRunningIndicator.svelte';
import type { AgentTurnRunningStatus } from './agentTurnRunningStatus.js';

let component: ReturnType<typeof mount>;
let host: HTMLDivElement;
afterEach(async () => {
  await unmount(component);
  host.remove();
});

it('重连使用独立主题色，只有文字扫光，Wi-Fi 保留分层动画', () => {
  host = document.createElement('div');
  document.body.append(host);
  const message = '正在重试';
  component = mount(AgentTurnRunningIndicator, {
    target: host,
    props: { status: { type: 'retrying', message } },
  });
  const icon = host.querySelector('svg.retry-wifi-icon');
  const label = host.querySelector(`span[title="${message}"]`);
  expect(icon?.querySelectorAll('path')).toHaveLength(3);
  expect(icon?.querySelectorAll('.signal-arc')).toHaveLength(2);
  expect(icon?.getAttribute('stroke-width')).toBe('2.8');
  expect(icon?.classList.contains('animate-spin')).toBe(false);
  const cycle = icon?.closest('.chat-turn-retry-cycle');
  expect(cycle?.classList.contains('text-[color:var(--color-chat-retry)]')).toBe(true);
  expect(label?.closest('.chat-turn-retry-cycle')).toBe(cycle);
  expect(icon?.closest('.retry-label')).toBeNull();
  expect(label?.classList.contains('retry-label')).toBe(true);
});

it('切换状态使用整句新节点，同一状态更新复用节点，只朗读新状态', async () => {
  const status = fromStore(writable<AgentTurnRunningStatus>({ type: 'processing', title: '处理文件' }));
  host = document.createElement('div');
  document.body.append(host);
  component = mount(AgentTurnRunningIndicator, {
    target: host,
    props: { get status() { return status.current; } },
  });
  flushSync();
  const original = host.querySelector('[title="处理文件"]')!;
  const announcement = host.querySelector('[role="status"] .sr-only');

  async function update(next: AgentTurnRunningStatus) {
    status.current = next;
    await tick();
  }

  await update({ type: 'retrying', message: '正在重连，第 1 次' });
  const retry = host.querySelector('[title="正在重连，第 1 次"]')!;
  expect(retry).not.toBe(original);
  expect(retry.children).toHaveLength(0);
  expect(retry.parentElement?.getAttribute('aria-hidden')).toBe('true');
  await update({ type: 'retrying', message: '正在重连，第 2 次' });
  expect(host.querySelector('[title="正在重连，第 2 次"]')).toBe(retry);
  await update({ type: 'processing', title: '继续处理' });
  expect(announcement?.textContent).toBe('继续处理');
});

it.each([
  [null, 'Processing…'],
  ['Verifying tests', 'Verifying tests'],
] as const)('按活动标题显示运行状态：%s', (title, label) => {
  host = document.createElement('div');
  document.body.append(host);
  component = mount(AgentTurnRunningIndicator, {
    target: host,
    props: { status: { type: 'processing', title } },
  });
  expect(host.querySelector('[role="status"] .sr-only')?.textContent).toBe(label);
  const line = host.querySelector('.text-swap-line');
  const icon = host.querySelector('.processing-icon');
  expect(line?.textContent).toBe(label);
  expect(line?.closest('.shimmer-surface')).not.toBeNull();
  expect(icon?.querySelectorAll('.processing-bar')).toHaveLength(3);
  expect(icon?.getAttribute('stroke-width')).toBe('2.8');
  expect(icon?.closest('.shimmer-surface')).toBeNull();
});
