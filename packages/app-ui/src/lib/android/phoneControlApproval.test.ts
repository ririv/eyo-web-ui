import { expect, it, vi } from 'vitest';
import { PhoneControlApprovalStore } from './phoneControlApproval.svelte';
import { PHONE_CONTROL_APPROVAL_METHOD } from './phoneControlApproval';
import { HOST_INTERACTION_CHANGED, RESTORE_INTERACTIONS_METHOD, publishHostInteractionEvent } from '$lib/hostInteractionSnapshot';

const envelope = (threadId: string, requestId: string) => ({
  threadId, requestId, kind: 'phoneControlApproval',
  payload: { requestId, request: { threadId, type: 'adb' } },
});

it('重开页面后加载原确认，且只回复一次', async () => {
  const rpc = vi.fn().mockResolvedValue({ hostRequests: [envelope('thread', 'id')] });
  const firstPage = new PhoneControlApprovalStore({ rpc }, vi.fn());
  firstPage.focus('thread');
  await firstPage.refresh();
  firstPage.focus(null);
  const page = new PhoneControlApprovalStore({ rpc }, vi.fn());
  page.focus('thread');
  await page.refresh();
  expect(page.pending?.requestId).toBe('id');
  expect(rpc.mock.calls.every(([method]) => method === RESTORE_INTERACTIONS_METHOD)).toBe(true);
  page.pending?.decide('accept');
  page.pending?.decide('decline');
  expect(rpc.mock.calls.filter(([, params]) => params.type === 'decide')).toEqual([
    [
      PHONE_CONTROL_APPROVAL_METHOD,
      { type: 'decide', threadId: 'thread', requestId: 'id', decision: 'accept' },
    ],
  ]);
});

it('从其它会话切回来才读取该会话的 Android 请求', async () => {
  const rpc = vi.fn().mockResolvedValue({ hostRequests: [envelope('thread', 'id')] });
  const page = new PhoneControlApprovalStore({ rpc }, vi.fn());
  const dispose = page.subscribe();
  try {
    page.focus('other');
    await page.refresh();
    rpc.mockClear();
    publishHostInteractionEvent(HOST_INTERACTION_CHANGED, { threadId: 'thread' });
    expect(rpc).not.toHaveBeenCalled();
    page.focus('thread');
    await page.refresh();
    expect(page.pending?.requestId).toBe('id');
  } finally {
    dispose();
  }
});

it('悬浮会话与主会话同时订阅，通知只刷新请求所属会话', async () => {
  let floatingPending = false;
  const rpc = vi.fn(async (_method, params) => ({
    hostRequests: params.threadIds.includes('floating') && floatingPending
      ? [envelope('floating', 'floating-approval')]
      : [],
  }));
  const view = new PhoneControlApprovalStore({ rpc } as ConstructorParameters<typeof PhoneControlApprovalStore>[0], vi.fn());
  const unsubscribe = view.subscribe();
  try {
    view.focus('main', 'floating');
    await view.refresh();
    expect(view.pendingFor('floating')).toBeNull();
    rpc.mockClear();
    floatingPending = true;
    publishHostInteractionEvent(HOST_INTERACTION_CHANGED, { threadId: 'floating' });
    await Promise.resolve();
    expect(rpc).toHaveBeenCalledExactlyOnceWith(RESTORE_INTERACTIONS_METHOD, { threadIds: ['floating'] });
    expect(view.pendingFor('floating')?.requestId).toBe('floating-approval');
    expect(view.pendingFor('main')).toBeNull();
    view.focus('floating', null);
    expect(view.pendingFor('floating')?.requestId).toBe('floating-approval');
  } finally {
    unsubscribe();
  }
});
