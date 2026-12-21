import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { BridgeClient } from '$lib/appServer';
import { UnconfirmedMessageDeliveryError } from '$lib/appServer/api/message-delivery';
import * as m from '$lib/paraglide/messages.js';
import type { SessionStatePayload } from '$lib/types';

export type RetainedDeliveryFeedback =
  | { type: 'delivery-pending'; message: string; text: string }
  | {
      type: 'retained-submission';
      message: string;
      text: string;
      retryLabel?: string;
      retry: () => Promise<void>;
      resend?: () => Promise<void>;
    };

type DeliveryState =
  | { type: 'waiting' }
  | { type: 'checking' }
  | { type: 'check-failed' }
  | { type: 'not-found' }
  | { type: 'sending' }
  | { type: 'send-failed'; message: string };

type RetainedDelivery = {
  threadId: string;
  clientUserMessageId: string;
  text: string;
  transmit: () => Promise<unknown>;
  messageFor: (error: unknown) => string;
  onAccepted?: () => void;
  state: DeliveryState;
};

/** Reconcile retained submissions by client message ID. Only explicit retry actions can send. */
export function createConversationDelivery(
  bridge: Pick<BridgeClient, 'checkConversationMessageDelivery'>,
  canAct: (threadId: string) => boolean,
) {
  const pending = new SvelteMap<string, RetainedDelivery>();
  const isCurrent = (entry: RetainedDelivery) => pending.get(entry.clientUserMessageId) === entry;

  function transition(entry: RetainedDelivery, state: DeliveryState) {
    const next = { ...entry, state };
    pending.set(entry.clientUserMessageId, next);
    return next;
  }

  function accept(entry: RetainedDelivery) {
    if (!isCurrent(entry)) return;
    pending.delete(entry.clientUserMessageId);
    entry.onAccepted?.();
  }

  async function sendAgain(entry: RetainedDelivery) {
    if (!canAct(entry.threadId) || !isCurrent(entry)) return;
    const sending = transition(entry, { type: 'sending' });
    try {
      await sending.transmit();
    } catch (error) {
      if (isCurrent(sending)) {
        transition(sending, error instanceof UnconfirmedMessageDeliveryError
          ? { type: 'waiting' }
          : { type: 'send-failed', message: sending.messageFor(error) });
      }
      return;
    }
    accept(sending);
  }

  async function check(entry: RetainedDelivery, intent: 'check-only' | 'explicit-resend') {
    if (!isCurrent(entry)) return;
    const checking = transition(entry, { type: 'checking' });
    let result: Awaited<ReturnType<BridgeClient['checkConversationMessageDelivery']>>;
    try {
      result = await bridge.checkConversationMessageDelivery(entry.threadId, entry.clientUserMessageId);
    } catch {
      if (isCurrent(checking)) transition(checking, { type: 'check-failed' });
      return;
    }
    if (!isCurrent(checking)) return;
    if (result === 'accepted') accept(checking);
    else if (intent === 'explicit-resend' && canAct(entry.threadId)) await sendAgain(checking);
    else transition(checking, { type: 'not-found' });
  }

  function synchronize(ready: boolean, session: SessionStatePayload | null) {
    const checks: Promise<void>[] = [];
    for (const entry of pending.values()) {
      const confirmed = session?.sessionItem.threadId === entry.threadId &&
        session.turns.some((turn) => turn.items.some((item) =>
          item.type === 'userMessage' && item.clientId === entry.clientUserMessageId));
      if (confirmed) untrack(() => accept(entry));
      // 等连接就绪后只自动核对一次。查无结果或读取失败都不自动重试。
      else if (ready && entry.state.type === 'waiting') {
        checks.push(untrack(() => check(entry, 'check-only')));
      }
    }
    return Promise.all(checks);
  }

  function feedbackFor(threadId: string): RetainedDeliveryFeedback | null {
    const entry = Array.from(pending.values()).findLast((entry) => entry.threadId === threadId);
    if (!entry) return null;
    const text = entry.text;
    switch (entry.state.type) {
      case 'waiting':
        return { type: 'delivery-pending', text, message: m.chat_delivery_unconfirmed() };
      case 'checking':
        return { type: 'delivery-pending', text, message: m.chat_delivery_checking() };
      case 'sending':
        return { type: 'delivery-pending', text, message: m.chat_delivery_resending() };
      case 'send-failed':
        return { type: 'retained-submission', text, message: entry.state.message, retry: () => sendAgain(entry) };
      case 'check-failed':
      case 'not-found': {
        const notFound = entry.state.type === 'not-found';
        const run = async (intent: 'check-only' | 'explicit-resend') => {
          if (canAct(entry.threadId)) await check(entry, intent);
        };
        return {
          type: 'retained-submission',
          text,
          message: notFound ? m.chat_delivery_not_found() : m.chat_delivery_check_failed(),
          retryLabel: m.chat_check_delivery(),
          retry: () => run('check-only'),
          ...(notFound ? { resend: () => run('explicit-resend') } : {}),
        };
      }
    }
  }

  return {
    remember(entry: Omit<RetainedDelivery, 'state'>, state: Extract<DeliveryState, { type: 'waiting' | 'send-failed' }>) {
      pending.set(entry.clientUserMessageId, { ...entry, state });
    },
    synchronize,
    feedbackFor,
  };
}
