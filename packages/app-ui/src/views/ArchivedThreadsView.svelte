<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { SvelteSet } from 'svelte/reactivity';
  import { Archive, ArchiveRestore, RefreshCcw } from '@lucide/svelte';
  import { AppSurface } from '@ririv/shared-kit-svelte';
  import type { AppServerThread } from '@ririv/codex-api';
  import { RunningIcon } from '@ririv/agent-ui';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '../lib/appServer';
  import { sharedMessageStore } from '../lib/stores/sharedMessageStore.svelte';
  import { getLocale } from '../lib/paraglide/runtime.js';
  import * as m from '../lib/paraglide/messages.js';
  import ConversationInlineFailure from '../lib/components/chat/conversation/ConversationInlineFailure.svelte';
  import { isMock } from '../lib/bridge/mockMode';
  import { MOCK_ARCHIVE_RELOAD, takeMockArchiveFailure } from '../lib/components/debug/mock-scenarios/archiveFailurePreview';

  type PaginationState = 'idle' | 'loading' | 'failed';
  type ArchivedThreadsState =
    | { type: 'loading' }
    | { type: 'failed' }
    | {
        type: 'ready';
        threads: AppServerThread[];
        nextCursor: string | null;
        pagination: PaginationState;
      };

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let state = $state<ArchivedThreadsState>({ type: 'loading' });
  const restoringThreadIds = new SvelteSet<string>();
  let loadRevision = 0;

  function threadTitle(thread: AppServerThread) {
    const name = thread.name?.trim();
    if (name) return name;
    const preview = thread.preview.trim();
    return preview || m.chat_new_chat();
  }

  function updatedAtLabel(thread: AppServerThread) {
    const locale = getLocale() === 'zh' ? 'zh-CN' : 'en-US';
    return new Date(thread.updatedAt * 1000).toLocaleString(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  async function requestPage(cursor: string | null) {
    const response = await bridge.threadList({
      archived: true,
      cursor,
      limit: 50,
      sortKey: 'updated_at',
      sortDirection: 'desc',
    });
    return response;
  }

  async function loadInitial(options?: { previewPagination: true }) {
    const revision = ++loadRevision;
    state = { type: 'loading' };
    try {
      const response = await requestPage(null);
      if (revision !== loadRevision) return;
      state = {
        type: 'ready',
        threads: response.data,
        nextCursor: response.nextCursor,
        pagination: 'idle',
      };
      if (options?.previewPagination) await loadMore();
    } catch (error) {
      if (revision !== loadRevision) return;
      console.error('加载已归档会话失败', safeErrorKind(error));
      state = { type: 'failed' };
    }
  }

  async function loadMore() {
    if (state.type !== 'ready' || state.nextCursor === null || state.pagination === 'loading') {
      return;
    }
    const current = state;
    const revision = loadRevision;
    state = { ...current, pagination: 'loading' };
    try {
      const response = await requestPage(current.nextCursor);
      if (revision !== loadRevision || state.type !== 'ready') return;
      state = {
        type: 'ready',
        // 恢复操作可能在分页请求期间移除了条目，不能再使用旧列表快照。
        threads: [...state.threads, ...response.data],
        nextCursor: response.nextCursor,
        pagination: 'idle',
      };
    } catch (error) {
      if (revision !== loadRevision) return;
      console.error('加载更多已归档会话失败', safeErrorKind(error));
      if (state.type === 'ready') state = { ...state, pagination: 'failed' };
    }
  }

  async function restoreThread(threadId: string) {
    if (restoringThreadIds.has(threadId)) return;
    restoringThreadIds.add(threadId);
    try {
      await bridge.threadUnarchive(threadId);
      if (state.type === 'ready') {
        state = { ...state, threads: state.threads.filter((thread) => thread.id !== threadId) };
      }
    } catch (error) {
      console.error('取消归档失败', safeErrorKind(error));
      sharedMessageStore.error(m.archived_sessions_restore_failed());
    } finally {
      restoringThreadIds.delete(threadId);
    }
  }

  onMount(() => {
    function loadPage() {
      const preview = isMock ? takeMockArchiveFailure() : null;
      void loadInitial(preview === 'pagination' ? { previewPagination: true } : undefined);
    }
    if (isMock) window.addEventListener(MOCK_ARCHIVE_RELOAD, loadPage);
    loadPage();
    return () => {
      loadRevision += 1;
      if (isMock) window.removeEventListener(MOCK_ARCHIVE_RELOAD, loadPage);
    };
  });
</script>

<div>
  {#if state.type === 'loading'}
    <div class="flex items-center justify-center gap-2 py-20 text-sm text-text-muted">
      <RunningIcon size={16} />
      <span>{m.chat_loading()}</span>
    </div>
  {:else if state.type === 'failed'}
    <div class="flex flex-col items-center py-20 text-center">
      <p class="text-sm text-text-secondary">{m.archived_sessions_load_failed()}</p>
      <button
        type="button"
        class="mt-3 flex items-center gap-1.5 rounded-control px-3 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent-soft"
        onclick={() => loadInitial()}
      >
        <RefreshCcw size={15} />
        <span>{m.archived_sessions_retry()}</span>
      </button>
    </div>
  {:else if state.threads.length === 0 && state.nextCursor === null}
    <div class="flex flex-col items-center py-20 text-center">
      <div
        class="flex size-11 items-center justify-center rounded-card bg-surface-base text-text-muted shadow-app-control"
      >
        <Archive size={22} />
      </div>
      <h2 class="mt-4 text-base font-semibold text-text-primary">
        {m.archived_sessions_empty()}
      </h2>
      <p class="mt-1 max-w-sm text-sm leading-5 text-text-muted">
        {m.archived_sessions_empty_desc()}
      </p>
    </div>
  {:else if state.threads.length > 0}
    <AppSurface tone="base" radius="card" padding="sm" shadow="control">
      <div class="divide-y divide-border-subtle">
        {#each state.threads as thread (thread.id)}
          <div class="flex min-h-16 items-center gap-3 px-3 py-2.5">
            <div
              class="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface-hover text-text-muted"
            >
              <Archive size={17} />
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-text-primary" title={threadTitle(thread)}>
                {threadTitle(thread)}
              </p>
              <p class="mt-0.5 truncate text-xs text-text-muted">
                {updatedAtLabel(thread)} · {thread.cwd}
              </p>
            </div>
            <button
              type="button"
              class="flex shrink-0 items-center gap-1.5 rounded-control px-2.5 py-2 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover disabled:opacity-50"
              disabled={restoringThreadIds.has(thread.id)}
              onclick={() => restoreThread(thread.id)}
              title={m.archived_sessions_restore()}
            >
              {#if restoringThreadIds.has(thread.id)}
                <RunningIcon size={15} />
              {:else}
                <ArchiveRestore size={15} />
              {/if}
              <span class="hidden sm:inline">{m.archived_sessions_restore()}</span>
            </button>
          </div>
        {/each}
      </div>
    </AppSurface>

  {/if}
  {#if state.type === 'ready' && state.nextCursor !== null}
    {#if state.pagination === 'failed'}
      <div class="mt-3">
        <ConversationInlineFailure message={m.archived_sessions_load_more_failed()} onRetry={loadMore} />
      </div>
    {:else}
      <div class="mt-3 flex justify-center">
        <button
          type="button"
          class="flex items-center gap-2 rounded-control px-3 py-2 text-sm text-text-secondary transition-colors hover:bg-surface-hover disabled:opacity-50"
          disabled={state.pagination === 'loading'}
          onclick={loadMore}
        >
          {#if state.pagination === 'loading'}<RunningIcon size={15} />{/if}
          <span>{m.archived_sessions_load_more()}</span>
        </button>
      </div>
    {/if}
  {/if}
</div>
