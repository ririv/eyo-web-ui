import { safeErrorKind } from '@ririv/shared-kit';
import type { AppServerThread } from '@ririv/codex-api';
import type { BridgeClient } from '$lib/appServer';

export const SIDEBAR_SEARCH_DELAY_MS = 250;

type SearchMatch = { thread: AppServerThread; snippet: string | null };
type SearchPage = { data: SearchMatch[]; nextCursor: string | null };
type SearchRequest = { result: Promise<SearchPage>; cancel?: () => Promise<void> };

export type SidebarSearchResults =
  | { kind: 'idle' }
  | { kind: 'loading'; rows: SearchMatch[] }
  | { kind: 'ready'; rows: SearchMatch[]; nextCursor: string | null }
  | { kind: 'error'; rows: SearchMatch[]; retryCursor: string | null };

export const IDLE_SIDEBAR_SEARCH_RESULTS = { kind: 'idle' } as const;

type SettledSearchResults = Exclude<SidebarSearchResults, { kind: 'loading' }>;

function mergeSearchPage(previous: SearchMatch[], incoming: SearchMatch[]): SearchMatch[] {
  const rows = new Map(previous.map((row) => [row.thread.id, row]));
  for (const row of incoming) {
    if (row.thread.parentThreadId === null) rows.set(row.thread.id, row);
  }
  return [...rows.values()];
}

export function buildSidebarSearchRows(
  titles: SidebarSearchResults,
  history: SidebarSearchResults,
  untitledLabel: string,
) {
  const rows = new Map<string, { id: string; title: string; snippet: string | null }>();
  for (const source of [titles, history]) {
    if (source.kind === 'idle') continue;
    for (const { thread, snippet } of source.rows) {
      const existing = rows.get(thread.id);
      const text = snippet?.trim() || null;
      if (existing) existing.snippet = text;
      else {
        rows.set(thread.id, {
          id: thread.id,
          title: thread.name?.trim() || thread.preview.trim() || untitledLabel,
          snippet: text,
        });
      }
    }
  }
  return [...rows.values()];
}

function searchParams(searchTerm: string, cursor: string | null) {
  return {
    searchTerm, cursor, limit: 24, sortKey: 'recency_at',
    sortDirection: 'desc', currentAccountOnly: false, archived: false,
  } as const;
}

type Publish = (state: SidebarSearchResults) => void;

export function createSidebarTitleSearch(list: BridgeClient['threadList'], publish: Publish) {
  return createSearchPage('会话标题', (query, cursor) => ({
    result: list({ ...searchParams(query, cursor), useStateDbOnly: true }).then((page) => ({
      data: page.data.map((thread) => ({ thread, snippet: null })),
      nextCursor: page.nextCursor,
    })),
  }), publish);
}

export function createSidebarHistorySearch(start: BridgeClient['startThreadSearch'], publish: Publish) {
  return createSearchPage('历史消息', (query, cursor, onPartial) =>
    start({ ...searchParams(query, cursor), includeAttachedThreads: false }, onPartial), publish);
}

function createSearchPage(
  scope: '会话标题' | '历史消息',
  start: (query: string, cursor: string | null, onPartial: (rows: SearchMatch[]) => void) => SearchRequest,
  publish: Publish,
) {
  type ActivePage = {
    timer?: ReturnType<typeof setTimeout>;
    request?: SearchRequest;
    previousState: SettledSearchResults;
  };
  let current: ActivePage | undefined;

  function stop() {
    const page = current;
    current = undefined;
    if (!page) return;
    clearTimeout(page.timer);
    void page.request?.cancel?.().catch((error) => {
      console.error('[Sidebar] 取消搜索失败', scope, safeErrorKind(error));
    });
  }

  function suspend() {
    if (!current) return;
    const { previousState } = current;
    stop();
    publish(previousState);
  }

  function search(
    query: string,
    cursor: string | null,
    previous: SearchMatch[],
    delay = 0,
    previousState: SettledSearchResults = IDLE_SIDEBAR_SEARCH_RESULTS,
  ) {
    stop();
    const page: ActivePage = { previousState };
    current = page;
    let rows = previous;
    publish({ kind: 'loading', rows });

    function run() {
      if (current !== page) return;
      page.request = start(query, cursor, (batch) => {
        if (current !== page) return;
        rows = mergeSearchPage(rows, batch);
        publish({ kind: 'loading', rows });
      });
      void page.request.result.then(
        (response) => {
          if (current !== page) return;
          current = undefined;
          // 上游的临时结果不保证出现在最终页，不能累加到最终结果。
          rows = mergeSearchPage(previous, response.data);
          publish({ kind: 'ready', rows, nextCursor: response.nextCursor });
        },
        (error) => {
          if (current !== page) return;
          current = undefined;
          console.error('[Sidebar] 搜索失败', scope, safeErrorKind(error));
          publish({ kind: 'error', rows: previous, retryCursor: cursor });
        },
      );
    }

    if (delay > 0) page.timer = setTimeout(run, delay);
    else run();
  }

  function more(query: string, results: SidebarSearchResults) {
    if (results.kind === 'ready' && results.nextCursor !== null)
      search(query, results.nextCursor, results.rows, 0, results);
  }

  function retry(query: string, results: SidebarSearchResults) {
    if (results.kind === 'error') search(query, results.retryCursor, results.rows, 0, results);
  }

  return { search, stop, suspend, more, retry };
}
