import { getContext, setContext } from 'svelte';
import type { ChatRenderItem } from '../../model/index.js';
import { animateInsertedRow, animateInsertedTrack, conversationInsertionDuration } from './chatInsertionMotion.js';

const INSERTION = Symbol('conversation-insertion');
const UPDATE_MOTION = Symbol('conversation-update-motion');

const entryKey = (item: ChatRenderItem) => `${item.type}:${item.data.id}`;

function sameEntryOrder(previous: readonly ChatRenderItem[], current: readonly ChatRenderItem[]): boolean {
  return previous.length === current.length && current.every((item, index) => {
    const old = previous[index];
    return old === item || (old.type === item.type && old.data.id === item.data.id);
  });
}

type PendingRow = {
  row: HTMLElement;
  content: HTMLElement;
  animation?: ReturnType<typeof animateInsertedRow>;
};

type MeasuredRow = { entry: PendingRow; height: number; bottom: number; padding: number };
type TrackPush = {
  track: HTMLElement;
  from: number;
  to: number;
  resume?: { animation: Animation; maskSize: string };
};

function measureTrackPushes(measured: MeasuredRow[], activePushes: WeakMap<HTMLElement, Animation>) {
  const candidates = new Map<HTMLElement, MeasuredRow[]>();
  const pushes: TrackPush[] = [];
  const pushedRows = new Set<PendingRow>();

  for (const data of measured) {
    const track = data.entry.row.parentElement;
    if (!track?.hasAttribute('data-conversation-push-track')) continue;
    const group = candidates.get(track);
    if (group) group.push(data);
    else candidates.set(track, [data]);
  }

  for (const [track, group] of candidates) {
    const tail = [...track.children].slice(-group.length);
    // 只有追加到过程末尾的连续新行才整批推入；正文前插入的条目仍原地展开。
    const newRows = new Set<Element>(group.map(({ entry }) => entry.row));
    if (!tail.every((child) => newRows.has(child))) continue;
    const last = group.find(({ entry }) => entry.row === tail.at(-1))!;
    const trackBox = track.getBoundingClientRect();
    const end = last.bottom - trackBox.top;
    const previous = activePushes.get(track);
    // 若上一批还在推入，从已显示的高度接着走，不能跳回上一批的起点。
    const resume = previous && previous.playState !== 'finished' && previous.playState !== 'idle'
      ? { animation: previous, maskSize: getComputedStyle(track).maskSize }
      : undefined;
    const from = resume ? trackBox.height : Math.max(0, end - group.reduce((sum, data) => sum + data.height, 0));
    if (end <= from) continue;
    pushes.push({ track, from, to: end, resume });
    for (const { entry } of group) pushedRows.add(entry);
  }

  return { pushes, pushedRows };
}

function createInsertionBatch(
  activePushes: WeakMap<HTMLElement, Animation>,
  activeAnimations: Set<Animation>,
) {
  const keys = new Set<string>();
  const rows = new Set<PendingRow>();
  const cancel = (animation: Animation | undefined) => {
    if (!animation) return;
    activeAnimations.delete(animation);
    animation.cancel();
  };
  const trackAnimation = (animation: Animation, done?: () => void) => {
    activeAnimations.add(animation);
    animation.onfinish = () => {
      activeAnimations.delete(animation);
      done?.();
    };
  };
  return {
    keys,
    discard() {
      keys.clear();
      rows.clear();
    },
    add(row: HTMLElement, content: HTMLElement) {
      const entry: PendingRow = { row, content };
      rows.add(entry);
      return {
        destroy() {
          rows.delete(entry);
          cancel(entry.animation?.layout);
          cancel(entry.animation?.visual);
        },
      };
    },
    settle() {
      keys.clear();
      // 正文完成首次 Markdown 排版后，先批量读取布局，再统一启动动画。
      const measured = [...rows].flatMap<MeasuredRow>((entry) => {
        if (entry.content.closest('[inert]')) return [];
        const { height, bottom } = entry.row.getBoundingClientRect();
        if (height === 0) return [];
        const padding = Number.parseFloat(getComputedStyle(entry.content).paddingBlockStart);
        return [{ entry, height, bottom, padding }];
      });
      rows.clear();
      const duration = conversationInsertionDuration(measured.reduce((sum, row) => sum + row.height, 0));
      const { pushes, pushedRows } = measureTrackPushes(measured, activePushes);
      for (const { track, from, to, resume } of pushes) {
        cancel(resume?.animation);
        const animation = animateInsertedTrack(track, from, to, duration, resume?.maskSize);
        activePushes.set(track, animation);
        trackAnimation(animation, () => {
          if (activePushes.get(track) === animation) activePushes.delete(track);
        });
      }
      for (const { entry, height, padding } of measured) {
        if (pushedRows.has(entry)) continue;
        entry.animation = animateInsertedRow(entry.row, entry.content, height, padding, duration);
        trackAnimation(entry.animation.layout);
        trackAnimation(entry.animation.visual);
      }
    },
  };
}

export type ConversationInsertionBatch = Pick<ReturnType<typeof createInsertionBatch>, 'add'>;

export function createConversationInsertion() {
  let previous: { threadId: string; items: readonly ChatRenderItem[]; keys: Set<string> } | undefined;
  const activePushes = new WeakMap<HTMLElement, Animation>();
  const activeAnimations = new Set<Animation>();
  let pending = createInsertionBatch(activePushes, activeAnimations);

  return {
    cancelMotion() {
      pending.discard();
      for (const animation of activeAnimations) animation.cancel();
      activeAnimations.clear();
    },
    update(threadId: string, items: ChatRenderItem[], baselineOnly = false) {
      const prior = previous;
      // 流式正文会产生新数组；条目没增删或移位时，保留动画索引，不为历史逐个拼键。
      if (prior?.threadId === threadId && sameEntryOrder(prior.items, items)) {
        pending.keys.clear();
        // 保留最新条目引用，下次直接跳过未改变的历史对象。
        prior.items = items;
        return;
      }
      const keys = items.map(entryKey);
      const current = new Set(keys);
      previous = { threadId, items, keys: current };
      const batch = createInsertionBatch(activePushes, activeAnimations);
      pending = batch;
      if (!prior || prior.threadId !== threadId || baselineOnly) return;
      const historyBoundary = keys.findIndex((key) => prior.keys.has(key));
      // 首次挂载、切会话和整批历史替换都建立基线；分页加在已有内容之前，不算新行。
      if (historyBoundary < 0 && prior.keys.size > 0) return;
      // 问答、审批等事件能插入最终回复之前，并不总是数组的最后一项。
      for (let index = historyBoundary + 1; index < keys.length; index++) {
        const key = keys[index];
        if (!prior.keys.has(key)) batch.keys.add(key);
      }
      // 本次渲染没有挂载的隐藏条目，不把入场延后到用户手动展开时。
      return batch.settle;
    },
    take(key: string): ConversationInsertionBatch | undefined {
      // 条目在过程与最终回复之间移位，或者被重新展开时，不重新播放进场。
      return pending.keys.delete(key) ? pending : undefined;
    },
  };
}

export function provideConversationInsertion(updateMotion: () => 'instant' | 'live') {
  setContext(UPDATE_MOTION, updateMotion);
  return setContext(INSERTION, createConversationInsertion());
}

export function useConversationUpdateMotion() {
  return getContext<(() => 'instant' | 'live') | undefined>(UPDATE_MOTION);
}
export function useConversationInsertion() {
  return getContext<ReturnType<typeof createConversationInsertion> | undefined>(INSERTION);
}

export function animateConversationInsertion(node: HTMLElement, takeBatch: () => ConversationInsertionBatch | undefined) {
  const batch = takeBatch();
  if (!batch || node.closest('[inert]') || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return;
  const row = node.parentElement;
  if (!row) throw new Error('消息行内容必须位于消息行容器内');
  return batch.add(row, node);
}
