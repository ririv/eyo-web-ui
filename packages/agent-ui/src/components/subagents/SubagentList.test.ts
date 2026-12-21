// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import type { SubagentStatus } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';
import SubagentList from './SubagentList.svelte';

it('选中行只用背景标记；状态图标仍分别着色并保留说明', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const states = {
    waiting: ['clock-3', m.chat_header_agent_waiting(), 'text-warning'],
    running: ['loader-circle', m.chat_header_agent_running(), 'text-info'],
    failed: ['circle-x', m.chat_header_agent_failed(), 'text-danger'],
    interrupted: ['circle-stop', m.chat_header_agent_interrupted(), 'text-violet-500 dark:text-violet-300'],
    completed: ['circle-check', m.chat_header_agent_completed(), 'text-success'],
  } as const;
  const statuses = [...(Object.keys(states) as Array<keyof typeof states>), 'unknown'] satisfies SubagentStatus[];
  // jsdom 没有布局，补齐选中行挂载时调用的滚动接口。
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value() {},
  });
  const component = mount(SubagentList, {
    target: host,
    props: {
      root: { threadId: 'root', label: '主会话' },
      currentThreadId: 'completed',
      showRoot: false,
      nodes: statuses.map((status) => ({
        threadId: status, label: status, status, startedAtMs: null, children: [],
      })),
      onSelect() {},
    },
  });
  try {
    flushSync();
    const rows = [...host.querySelectorAll('li button')];
    const selectedRow = host.querySelector('li[aria-current="page"] > button');
    expect(selectedRow?.classList.contains('bg-surface-selected')).toBe(true);
    expect(selectedRow?.querySelectorAll('svg')).toHaveLength(1);
    for (const [index, status] of statuses.entries()) {
      const row = rows[index]!;
      const badge = row.querySelector('span[title]');
      if (status === 'unknown') {
        expect(badge).toBeNull();
        continue;
      }
      const [icon, description, tone] = states[status];
      expect(badge?.querySelector(`svg.lucide-${icon}`)).not.toBeNull();
      expect(Array.from(badge?.classList ?? [])).toEqual(expect.arrayContaining(tone.split(' ')));
      expect(badge?.getAttribute('title')).toBe(description);
      expect(badge?.querySelector('.sr-only')?.textContent).toBe(description);
    }
  } finally {
    await unmount(component);
    host.remove();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});
