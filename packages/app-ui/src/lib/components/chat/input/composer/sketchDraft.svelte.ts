import { SvelteMap } from 'svelte/reactivity';
import { untrack } from 'svelte';
import { randomId } from '@ririv/shared-kit';
import type { Ink, SketchSheet } from '@ririv/sketch-ui';

export type SketchAttachment = Readonly<{ id: string; url: string }>;
type Draft = Readonly<{
  ink?: Ink;
  sheet: SketchSheet;
  attachment: (SketchAttachment & { source: SketchSheet }) | null;
}>;
const drafts = new SvelteMap<string, Draft | null>();
const reads = new Map<string, Promise<void>>();
let connection: Promise<IDBDatabase> | undefined;

function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('infinity.sketch-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = undefined;
    throw error;
  }));
}

async function read(key: string) {
  const db = await database();
  const stored = await new Promise<Draft | undefined>((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (!drafts.has(key)) {
    drafts.set(
      key,
      stored ? { sheet: stored.sheet, ink: stored.ink, attachment: stored.attachment } : null,
    );
  }
}

function load(key: string) {
  const inFlight = reads.get(key);
  if (inFlight) return inFlight;
  if (drafts.has(key)) return Promise.resolve();
  const request = read(key).finally(() => reads.delete(key));
  reads.set(key, request);
  return request;
}

async function persist(key: string, draft: Draft | null) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    const store = tx.objectStore('drafts');
    if (draft === null) store.delete(key);
    else store.put(draft, key);
  });
}

function write(key: string, draft: Draft | null, onError: () => void) {
  drafts.set(key, draft);
  void persist(key, draft).catch(onError);
}

type BoardTarget = { key: string; onError: () => void };
type BoardState =
  | { type: 'closed' }
  | { type: 'opening'; target: BoardTarget }
  | { type: 'open'; target: BoardTarget };
let board = $state.raw<BoardState>({ type: 'closed' });

function close() {
  board = { type: 'closed' };
}

/** The app shell owns the modal so switching composer layouts cannot close it. */
export const composerSketchDialog = {
  get key() {
    return board.type === 'closed' ? null : board.target.key;
  },
  get isOpen() {
    return board.type === 'open';
  },
  get drawing() {
    if (board.type !== 'open') return null;
    const draft = drafts.get(board.target.key);
    return { sheet: draft?.sheet ?? [], ink: draft?.ink };
  },
  async open(key: string, onError: () => void) {
    const target = { key, onError };
    board = { type: 'opening', target };
    try {
      await load(key);
      if (board.type === 'opening' && board.target === target)
        board = { type: 'open', target };
    } catch {
      if (board.type === 'opening' && board.target === target) {
        close();
        onError();
      }
    }
  },
  close,
  update(sheet: SketchSheet, ink: Ink) {
    if (board.type !== 'open') return;
    const { key, onError } = board.target;
    write(key, { ink, sheet, attachment: drafts.get(key)?.attachment ?? null }, onError);
  },
  chooseInk(ink: Ink) {
    if (board.type !== 'open') return;
    const { key, onError } = board.target;
    const draft = drafts.get(key);
    if (draft?.ink === ink) return;
    write(key, { ink, sheet: draft?.sheet ?? [], attachment: draft?.attachment ?? null }, onError);
  },
  attach(url: string) {
    if (board.type !== 'open') return;
    const { key, onError } = board.target;
    const draft = drafts.get(key);
    const sheet = draft?.sheet ?? [];
    write(
      key,
      { ink: draft?.ink, sheet, attachment: { id: randomId(), url, source: sheet } },
      onError,
    );
    close();
  },
};

/** Scopes an exported attachment to the composer document. */
export function createComposerSketch(getKey: () => string, onPersistenceError: () => void) {
  const current = $derived(drafts.get(getKey()));
  $effect(() => {
    const key = getKey();
    // 用户打开画板时再显示读取错误，不打扰没有使用画板的文本输入。
    untrack(() => {
      void load(key).catch(() => {});
    });
  });
  return {
    get attachment() {
      return current?.attachment ?? null;
    },
    open() {
      return composerSketchDialog.open(getKey(), onPersistenceError);
    },
    remove() {
      if (current) write(getKey(), { ...current, attachment: null }, onPersistenceError);
    },
    clearSent(key: string, sent: SketchAttachment) {
      const draft = drafts.get(key);
      if (draft?.attachment?.id !== sent.id) return;
      // 若提交期间又画了新内容，只移除旧图片，不清空未附加的新稿。
      write(
        key,
        draft.sheet === draft.attachment.source ? null : { ...draft, attachment: null },
        onPersistenceError,
      );
    },
  };
}
