import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockAction } from '$lib/bridge/mock';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import type { BridgeClient } from '$lib/appServer';
import type { ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
import { chatScenarios } from './chat';
import { composerScenarios } from './composer';
import { notificationScenarios } from './notifications';

describe('站内通知 Mock', () => {
  afterEach(() => {
    sharedMessageStore.list = [];
  });

  it('保留四种样式样例，并将真实通知按功能分组', () => {
    const act = vi.fn(() => () => {});
    const section = notificationScenarios({ act });
    expect(section.tab).toBe('notifications');
    expect(act.mock.calls).toEqual([
      [MockAction.NotifyInfo],
      [MockAction.NotifySuccess],
      [MockAction.NotifyWarning],
      [MockAction.NotifyError],
    ]);
    const groups = section.entries.filter((entry) => 'entries' in entry);
    expect(groups.map((group) => group.id)).toEqual([
      'notifications:chat',
      'notifications:sessions-workspaces',
      'notifications:models-account',
      'notifications:plugins',
      'notifications:device',
      'notifications:server',
    ]);
    for (const group of groups) {
      expect(group.collapsedByDefault).toBe(true);
      const labels = group.entries.map((entry) => entry.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it('实际通知直接预览站内提示', () => {
    const act = vi.fn(() => vi.fn());
    const section = notificationScenarios({ act });
    const previews = section.entries.flatMap((entry) => 'entries' in entry ? entry.entries : []);
    const linkCopied = previews.find((entry) => entry.label === m.session_link_copied());

    linkCopied!.run();

    expect(sharedMessageStore.list).toMatchObject([
      { text: m.session_link_copied(), type: 'SUCCESS' },
    ]);
    for (const { value } of act.mock.results) expect(value).not.toHaveBeenCalled();
  });

  it('非通知的失败预览只出现在对应的主标签分组', () => {
    const act = vi.fn(() => () => {});
    const api = vi.fn(() => () => {});
    const actions = { act, api, trigger: vi.fn() };
    const bridge = {} as BridgeClient;
    const notifications = notificationScenarios({ act });
    const notificationLabels = notifications.entries.flatMap((entry) =>
      'entries' in entry ? entry.entries.map(({ label }) => label) : [entry.label]);
    for (const label of [
      m.chat_continue_failed(), m.chat_interrupt_failed(),
      m.chat_queue_edit_failed(), m.archived_sessions_load_failed(),
    ]) expect(notificationLabels).not.toContain(label);

    const sections = [
      ...chatScenarios(actions, bridge, { phase: () => null, active: () => false }),
      ...composerScenarios(actions, bridge, {} as ExecutionEnvironmentService, vi.fn()),
    ];
    for (const [label, id] of [
      [m.chat_send_failed(), 'interactions'],
      [m.chat_load_history_failed(), 'sessions'],
      [m.mock_card_reply_send_failed(), 'bottom'],
      [m.chat_queue_edit_failed(), 'bottom'],
      [m.chat_continue_failed(), 'interactions'],
      [m.mock_chat_interrupt_failure(), 'interactions'],
    ]) {
      expect(notificationLabels).not.toContain(label);
      const matches = sections.flatMap((section) => section.entries
        .filter((entry) => entry.label === label)
        .map(() => ({ id: section.id, tab: section.tab })));
      expect(matches).toEqual([{ id, tab: 'main' }]);
    }
  });
});
