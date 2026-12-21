// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import ChatRenderItemView from '../conversation/ChatRenderItemView.svelte';
import { ChatRenderItemType, type GuardianReviewItem } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  host.remove();
});

describe('独立自动审批事件行', () => {
  it.each([
    ['inProgress', m.guardian_review_status_in_progress(), 'text-warning'],
    ['approved', m.guardian_review_status_approved(), 'text-success'],
    ['denied', m.guardian_review_status_denied(), 'text-danger'],
    ['timedOut', m.guardian_review_status_timed_out(), 'text-[var(--color-chat-event-title)]'],
    ['aborted', m.guardian_review_status_aborted(), 'text-[var(--color-chat-event-title)]'],
  ] as const)('%s 使用共享非交互事件行，保留状态与图标颜色', (status, label, color) => {
    const data: GuardianReviewItem = {
      id: 'review',
      status,
      action: {
        type: 'networkAccess',
        target: 'https://example.invalid',
        host: 'example.invalid',
        port: 443,
      },
      rationale: '固定测试审批说明',
    };
    component = mount(ChatRenderItemView, {
      target: host, props: { item: { type: ChatRenderItemType.GuardianReview, data } },
    });
    flushSync();
    const row = host.querySelector('.chat-agent-event-row')!;
    expect(row.tagName).toBe('DIV');
    expect(row.textContent).toContain(label);
    expect(row.textContent).toContain(
      m.guardian_review_action_network({ target: 'https://example.invalid' }),
    );
    expect(row.querySelector('svg')?.classList.contains(color)).toBe(true);
    expect(row.querySelector('button')).toBeNull();
    expect(row.querySelector('[aria-expanded]')).toBeNull();
    expect(row.querySelectorAll('.shimmer-surface')).toHaveLength(status === 'inProgress' ? 1 : 0);
  });
});
