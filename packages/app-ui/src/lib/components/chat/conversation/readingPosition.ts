import { CONVERSATION_READING_STORAGE_KEY } from '$lib/storageKeys';

export type ReadingPosition =
  | { type: 'following' }
  | { type: 'reading'; anchorId: string; offset: number };

const MAX_SAVED_THREADS = 100;

function readEntries(storage: Storage): [string, ReadingPosition][] {
  const raw = storage.getItem(CONVERSATION_READING_STORAGE_KEY);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.length > MAX_SAVED_THREADS)
    throw new Error('阅读位置记录无效');
  return value.map((entry: unknown) => {
    if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string')
      throw new Error('阅读位置记录无效');
    const position: unknown = entry[1];
    if (typeof position !== 'object' || position === null || !('type' in position))
      throw new Error('阅读位置记录无效');
    if (position.type === 'following') return [entry[0], { type: 'following' }];
    if (
      position.type === 'reading' &&
      'anchorId' in position &&
      typeof position.anchorId === 'string' &&
      'offset' in position &&
      typeof position.offset === 'number' &&
      Number.isFinite(position.offset)
    )
      return [entry[0], { type: 'reading', anchorId: position.anchorId, offset: position.offset }];
    throw new Error('阅读位置记录无效');
  });
}

export function readReadingPosition(
  storage: Storage,
  threadId: string,
): ReadingPosition | undefined {
  return new Map(readEntries(storage)).get(threadId);
}

/** 仅保存最近会话的稳定内容锚点，不保存正文，也不依赖分页后的绝对像素高度。 */
export function writeReadingPosition(
  storage: Storage,
  threadId: string,
  position: ReadingPosition,
) {
  const entries = new Map(readEntries(storage));
  entries.delete(threadId);
  entries.set(threadId, position);
  storage.setItem(
    CONVERSATION_READING_STORAGE_KEY,
    JSON.stringify([...entries].slice(-MAX_SAVED_THREADS)),
  );
}

export function captureReadingPosition(
  container: HTMLElement,
  following: boolean,
): ReadingPosition | null {
  if (following) return { type: 'following' };
  const top = container.getBoundingClientRect().top;
  const anchors = container.querySelectorAll<HTMLElement>('[data-reading-anchor]');
  // 长会话只测量对数个锚点，避免每个 scroll 都线性触发上千次几何读取。
  let low = 0;
  let high = anchors.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (anchors[middle].getBoundingClientRect().bottom <= top) low = middle + 1;
    else high = middle;
  }
  const anchor = anchors[low];
  return anchor
    ? {
        type: 'reading',
        anchorId: anchor.dataset.readingAnchor!,
        offset: anchor.getBoundingClientRect().top - top,
      }
    : null;
}

export function resolveReadingScrollTop(
  container: HTMLElement,
  position: Extract<ReadingPosition, { type: 'reading' }>,
): number | null {
  const anchor = [...container.querySelectorAll<HTMLElement>('[data-reading-anchor]')].find(
    (element) => element.dataset.readingAnchor === position.anchorId,
  );
  return anchor
    ? container.scrollTop +
        anchor.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        position.offset
    : null;
}
