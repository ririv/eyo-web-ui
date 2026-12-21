import { tick, untrack } from 'svelte';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import {
  buildSidebarSearchRows,
  createSidebarHistorySearch,
  createSidebarTitleSearch,
  IDLE_SIDEBAR_SEARCH_RESULTS,
  SIDEBAR_SEARCH_DELAY_MS,
  type SidebarSearchResults,
} from './sidebarSearchResults';

export type SidebarSearchScope = 'title' | 'messages' | 'all';

type SessionSearchState =
  | { kind: 'closed' }
  | { kind: 'open'; query: string; scope: SidebarSearchScope };

const IDLE = IDLE_SIDEBAR_SEARCH_RESULTS;

export function createSidebarSearch(
  bridge: BridgeClient,
  options: { drawerHidden: () => boolean },
) {
  let sessionSearch = $state<SessionSearchState>({ kind: 'closed' });
  let titleResults = $state<SidebarSearchResults>(IDLE);
  let historyResults = $state<SidebarSearchResults>(IDLE);
  const titleSearch = createSidebarTitleSearch(
    (params) => bridge.threadList(params),
    (state) => { titleResults = state; },
  );
  const historySearch = createSidebarHistorySearch(
    (params, onPartial) => bridge.startThreadSearch(params, onPartial),
    (state) => {
      historyResults = state;
    },
  );
  function stopSearch() {
    titleSearch.stop();
    historySearch.stop();
  }
  function resetSearchResults() {
    stopSearch();
    titleResults = IDLE;
    historyResults = IDLE;
  }
  $effect(() => stopSearch);
  let sessionSearchFieldElement = $state<HTMLDivElement>();
  let sessionSearchScopeElement = $state<HTMLDivElement>();
  let sessionSearchList = $state<HTMLDivElement>();
  let sessionSearchInput = $state<HTMLInputElement>();
  let sessionSearchTriggerElement = $state<HTMLButtonElement>();

  async function toggleSessionSearch() {
    if (sessionSearch.kind === 'open') {
      closeSessionSearch();
      return;
    }
    sessionSearch = { kind: 'open', query: '', scope: 'title' };
    await tick();
    sessionSearchInput?.focus();
  }

  function updateSessionSearch(query: string) {
    if (sessionSearch.kind !== 'open') return;
    const { query: previous, scope } = sessionSearch;
    sessionSearch = { kind: 'open', query, scope };
    const term = query.trim();
    if (term === previous.trim()) return;
    resetSearchResults();
    if (term) startSearch(term, scope, SIDEBAR_SEARCH_DELAY_MS);
  }

  function startSearch(term: string, scope: SidebarSearchScope, delay = 0) {
    if (scope !== 'messages' && titleResults.kind === 'idle')
      titleSearch.search(term, null, [], delay);
    if (scope !== 'title' && historyResults.kind === 'idle')
      historySearch.search(term, null, [], delay);
  }

  function selectScope(scope: SidebarSearchScope) {
    if (sessionSearch.kind !== 'open' || sessionSearch.scope === scope) return;
    const { query } = sessionSearch;
    sessionSearch = { kind: 'open', query, scope };
    if (scope === 'title') historySearch.suspend();
    if (scope === 'messages') titleSearch.suspend();
    const term = query.trim();
    if (term) startSearch(term, scope);
  }

  async function searchMessagesFromEmpty() {
    selectScope('messages');
    await tick();
    const scopes = sessionSearchScopeElement ?? sessionSearchFieldElement;
    scopes?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus();
  }

  function handleSessionSearchInput(event: Event & { currentTarget: HTMLInputElement }) {
    if (event instanceof InputEvent && event.isComposing) return;
    updateSessionSearch(event.currentTarget.value);
  }

  function closeSessionSearch() {
    if (sessionSearch.kind === 'closed') return;
    resetSearchResults();
    sessionSearch = { kind: 'closed' };
    sessionSearchInput?.blur();
  }

  async function dismissInlineSearch() {
    closeSessionSearch();
    await tick();
    sessionSearchTriggerElement?.focus();
  }

  function loadMore() {
    if (sessionSearch.kind !== 'open') return;
    const term = sessionSearch.query.trim();
    titleSearch.more(term, visibleTitles);
    historySearch.more(term, visibleHistory);
  }

  function retrySearch() {
    if (sessionSearch.kind !== 'open') return;
    const term = sessionSearch.query.trim();
    titleSearch.retry(term, visibleTitles);
    historySearch.retry(term, visibleHistory);
  }

  $effect(() => {
    if (options.drawerHidden()) untrack(closeSessionSearch);
  });

  function isSessionSearchTarget(target: EventTarget | null) {
    return (
      target instanceof Node &&
      (sessionSearchFieldElement?.contains(target) ||
        sessionSearchScopeElement?.contains(target) ||
        sessionSearchTriggerElement?.contains(target) ||
        sessionSearchList?.contains(target))
    );
  }

  function handleSessionSearchFocusOut(event: FocusEvent) {
    // 触屏点击按钮不一定转移焦点；点外部统一交给 Pointer Events 判断。
    if (event.relatedTarget && !isSessionSearchTarget(event.relatedTarget)) closeSessionSearch();
  }

  function handleSessionSearchPointerDown(event: PointerEvent) {
    if (sessionSearch.kind === 'closed' || !(event.target instanceof Node)) return;
    if (!isSessionSearchTarget(event.target)) closeSessionSearch();
  }

  let normalizedSessionSearchQuery = $derived(
    sessionSearch.kind === 'open' ? sessionSearch.query.trim() : '',
  );
  let scope = $derived(sessionSearch.kind === 'open' ? sessionSearch.scope : null);
  let visibleTitles = $derived(scope === 'title' || scope === 'all' ? titleResults : IDLE);
  let visibleHistory = $derived(scope === 'messages' || scope === 'all' ? historyResults : IDLE);

  let hasMore = $derived(
    (visibleTitles.kind === 'ready' && visibleTitles.nextCursor !== null) ||
    (visibleHistory.kind === 'ready' && visibleHistory.nextCursor !== null),
  );
  let searchRows = $derived(
    buildSidebarSearchRows(visibleTitles, visibleHistory, m.chat_new_chat()),
  );

  return {
    get state() {
      return sessionSearch;
    },
    get normalizedQuery() {
      return normalizedSessionSearchQuery;
    },
    get titleStatus() {
      return visibleTitles.kind;
    },
    get historyStatus() {
      return visibleHistory.kind;
    },
    get hasMore() {
      return hasMore;
    },
    get noResults() {
      return scope !== null &&
        (scope === 'messages' || visibleTitles.kind === 'ready') &&
        (scope === 'title' || visibleHistory.kind === 'ready') &&
        !hasMore && searchRows.length === 0;
    },
    get rows() {
      return searchRows;
    },
    get fieldElement() {
      return sessionSearchFieldElement;
    },
    set fieldElement(element: HTMLDivElement | undefined) {
      sessionSearchFieldElement = element;
    },
    get scopeElement() {
      return sessionSearchScopeElement;
    },
    set scopeElement(element: HTMLDivElement | undefined) {
      sessionSearchScopeElement = element;
    },
    get listElement() {
      return sessionSearchList;
    },
    set listElement(element: HTMLDivElement | undefined) {
      sessionSearchList = element;
    },
    get inputElement() {
      return sessionSearchInput;
    },
    set inputElement(element: HTMLInputElement | undefined) {
      sessionSearchInput = element;
    },
    get triggerElement() {
      return sessionSearchTriggerElement;
    },
    set triggerElement(element: HTMLButtonElement | undefined) {
      sessionSearchTriggerElement = element;
    },
    toggle: toggleSessionSearch,
    update: updateSessionSearch,
    selectScope,
    searchMessagesFromEmpty,
    handleInput: handleSessionSearchInput,
    close: closeSessionSearch,
    dismissInline: dismissInlineSearch,
    loadMore,
    retry: retrySearch,
    handleFocusOut: handleSessionSearchFocusOut,
    handlePointerDown: handleSessionSearchPointerDown,
  };
}

export type SidebarSearch = ReturnType<typeof createSidebarSearch>;
