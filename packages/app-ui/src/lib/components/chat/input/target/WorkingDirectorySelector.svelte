<script lang="ts">
  import { getContext, onDestroy, untrack } from 'svelte';
  import { ArrowUp, Check, ChevronRight, Folder, FolderOpen, CornerLeftUp } from '@lucide/svelte';
  import { AppListRow, IconButton } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { DirectoryEntry, DirectoryListing } from '$lib/appServer/api/config';
  import type { ExecutionEnvironmentDestination } from '$lib/appServer/runtime/execution-environments.svelte';
  import type { WorkspaceItem } from '$lib/types';
  import { APP_COMPACT_CONTROL_SIZE } from '$lib/styles/appControls';
  import { directoryBreadcrumbs, joinDirectoryEntry } from '$lib/workspaces/directoryPath';
  import PageBreadcrumbs from '$lib/components/ui/PageBreadcrumbs.svelte';
  import ComposerSelect from './ComposerSelect.svelte';

  let {
    destination,
    environmentId,
    environmentName,
    workspaces,
    selectedPath,
    onSelect,
    onAddWorkspace,
    browser = { type: 'menu' },
  }: {
    /** 浏览哪个会话的执行环境。连接由 bridge 按这个目标解析。 */
    destination: ExecutionEnvironmentDestination;
    /** 当前选中的执行环境；`null` 表示本机。仅用于展示和按环境失效浏览状态。 */
    environmentId: string | null;
    environmentName: string;
    /** 已经属于当前环境的工作区，由调用方筛选。 */
    workspaces: WorkspaceItem[];
    selectedPath: string | null;
    onSelect: (path: string | null) => void;
    onAddWorkspace: (path: string, environmentId: string | null) => void;
    browser?: { type: 'menu' } | { type: 'inline'; read: (path?: string) => Promise<DirectoryListing>; initialPath?: string };
  } = $props();

  type BrowseState =
    | { type: 'closed' }
    /** 目标环境还没连上，正在连接。SSH 这一步可能要几秒，甚至会弹凭据界面。 */
    | { type: 'connecting' }
    /** 保留上一层列表，让工具栏在切换目录时原地不动。 */
    | { type: 'loading'; previous: ReadyState | null }
    | ReadyState
    | { type: 'failed'; message: string };

  type ReadyState = {
    type: 'ready';
    path: string;
    parent: string | null;
    entries: DirectoryEntry[];
    environmentId: string | null;
    request: number;
  };

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);

  let isOpen = $state(untrack(() => browser.type === 'inline'));
  let browseState = $state<BrowseState>({ type: 'closed' });
  /** 本环境是否已经成功列过目录，用来决定再次浏览时要不要提示「正在连接」。 */
  let isEnvironmentReady = $state(false);
  let requestRevision = 0;
  const destinationKey = $derived(destination.type === 'thread' ? destination.threadId : null);
  onDestroy(() => {
    requestRevision++;
  });

  let buttonLabel = $derived(
    selectedPath === null ? m.working_directory_default() : folderName(selectedPath),
  );

  function folderName(path: string) {
    return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
  }

  /**
   * 浏览目录会在需要时把目标环境连上。
   *
   * 连接本来就是懒发生的——用户在设置里选中环境时并不会连。但「浏览这台机器的目录」
   * 这个动作本身就意味着现在要用它，所以这里主动触发连接，而不是让用户先去发条消息。
   */
  async function loadDirectory(path?: string) {
    const request = ++requestRevision;
    const requestedEnvironment = environmentId;
    const requestedDestination = destinationKey;
    // 异步响应必须仍属于同一次打开、同一个环境和会话。
    const isCurrent = () =>
      request === requestRevision &&
      isOpen &&
      environmentId === requestedEnvironment &&
      destinationKey === requestedDestination;
    const previous = browseState.type === 'ready'
      ? browseState
      : browseState.type === 'loading' ? browseState.previous : null;
    browseState = isEnvironmentReady ? { type: 'loading', previous } : { type: 'connecting' };
    try {
      const listing = await (browser.type === 'inline'
        ? browser.read(path)
        : bridge.browseWorkingDirectory(destination, path));
      if (!isCurrent()) return;
      isEnvironmentReady = true;
      browseState = {
        type: 'ready',
        environmentId: requestedEnvironment,
        request,
        path: listing.path,
        parent: listing.parent,
        entries: listing.entries.filter((entry) => entry.isDirectory),
      };
    } catch (error) {
      if (!isCurrent()) return;
      browseState = {
        type: 'failed',
        message: m.working_directory_read_failed({
          detail: error instanceof Error ? error.message : String(error),
        }),
      };
    }
  }

  /** 每次重新打开都回到列表，避免带着上一个环境的浏览位置。 */
  function handleOpen() {
    requestRevision++;
    browseState = { type: 'closed' };
  }

  function selectPath(path: string | null) {
    onSelect(path);
    isOpen = false;
  }

  /**
   * 浏览确认走新增路径：新目录还不在 workspaces 里，onSelect 找不到它。
   * 由调用方在登记工作区的同时完成选中。
   */
  function confirmBrowsedDirectory(current: ReadyState) {
    if (current.request !== requestRevision || current.environmentId !== environmentId) return;
    onAddWorkspace(current.path, current.environmentId);
    isOpen = false;
  }

  /** 环境变了就丢掉浏览结果和连接状态：上一个环境的路径在新环境里不存在。 */
  $effect(() => {
    void environmentId;
    void destinationKey;
    requestRevision++;
    browseState = { type: 'closed' };
    isEnvironmentReady = false;
    const source = browser;
    if (source.type === 'inline') untrack(() => void loadDirectory(source.initialPath));
  });
  $effect(() => {
    if (!isOpen) requestRevision++;
  });
</script>

{#if browser.type === 'inline'}
  <!--
    固定高度：进出目录时列表长短不同，对话框不跟着伸缩。
    行内边距取「图标按钮 − 图标列」的一半，行首、行尾图标与贴边按钮的图标同列。
  -->
  <div class="app-form-list [--app-list-inset:calc((2rem-1.25rem)/2)] flex h-[min(24rem,60dvh)] min-h-0 flex-col overflow-hidden">
    {@render toolbar()}
    <div class="min-h-0 overflow-y-auto overscroll-contain" data-sheet-content-scroll>
      {@render contents()}
    </div>
  </div>
{:else}
  <ComposerSelect
  bind:isOpen
  label={m.working_directory_selector_label()}
  valueLabel={buttonLabel}
  title={selectedPath ?? m.working_directory_default()}
  onOpen={handleOpen}
  fixedContent={toolbar}
>
  {#snippet icon()}
    <Folder size={14} class="shrink-0" />
  {/snippet}

  {#snippet header()}
    <span class="shrink-0 truncate text-[11px] text-text-secondary">{environmentName}</span>
  {/snippet}

  {#snippet children()}
    {@render contents()}
  {/snippet}
  </ComposerSelect>
{/if}

{#snippet toolbar()}
  {@const shown = browseState.type === 'ready'
    ? browseState
    : browseState.type === 'loading' ? browseState.previous : null}
  {#if shown}
    {@const current = shown}
    {@const parent = current.parent}
    {@const crumbs = directoryBreadcrumbs(current.path, current.parent)}
    <!-- 两侧按钮比行内容外扩半个「图标按钮 − 图标列」，图标与行首、行尾图标同列。 -->
    <div class="px-[calc(var(--app-list-inset)-(2rem-1.25rem)/2)] flex min-w-0 shrink-0 items-center gap-1 border-b border-border-subtle py-1.5">
      <IconButton
        size={APP_COMPACT_CONTROL_SIZE.iconButton}
        title={m.working_directory_parent()}
        disabled={parent === null}
        onclick={parent === null ? undefined : () => void loadDirectory(parent)}
        class="touch-target rounded-full text-text-secondary hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-border-strong focus-visible:ring-inset"
      ><ArrowUp size={16} aria-hidden="true" /></IconButton>
      <div class="min-w-0 flex-1">
        <PageBreadcrumbs
          label={m.working_directory_breadcrumb_label()}
          current="location"
          overflow="scroll"
          items={crumbs.map(({ path, label }, i) => ({
            key: path, label, title: path,
            onclick: i < crumbs.length - 1 ? () => void loadDirectory(path) : undefined,
          }))}
        />
      </div>
      <IconButton
        size={APP_COMPACT_CONTROL_SIZE.iconButton}
        variant="primary"
        title={m.working_directory_use_this_folder()}
        onclick={() => confirmBrowsedDirectory(current)}
        class="touch-target rounded-full focus-visible:ring-2 focus-visible:ring-accent"
      ><Check size={16} aria-hidden="true" /></IconButton>
    </div>
  {/if}
{/snippet}

{#snippet contents()}
    {#if browseState.type === 'closed'}
      {#if browser.type === 'menu'}
      <AppListRow
        class="app-list-row"
        radius="menu"
        leadingColor="inherit"
        role="radio"
        ariaChecked={selectedPath === null}
        selected={selectedPath === null}
        onclick={() => selectPath(null)}
      >
        {#snippet leading()}<FolderOpen size={14} />{/snippet}
        <span class="block min-w-0 truncate font-medium">{m.working_directory_default()}</span>
      </AppListRow>

      {#each workspaces as workspace (workspace.id)}
        <AppListRow
          class="app-list-row"
          radius="menu"
          leadingColor="inherit"
          role="radio"
          ariaChecked={selectedPath === workspace.path}
          selected={selectedPath === workspace.path}
          onclick={() => selectPath(workspace.path)}
        >
          {#snippet leading()}<Folder size={14} />{/snippet}
          <span class="block min-w-0 truncate font-medium" title={workspace.path}>
            {workspace.name}
          </span>
        </AppListRow>
      {/each}
      {/if}

      <AppListRow
        class="app-list-row"
        radius="menu"
        leadingColor="inherit"
        onclick={() => void loadDirectory()}
      >
        {#snippet leading()}<ChevronRight size={14} />{/snippet}
        <span class="block min-w-0 truncate font-medium">{m.working_directory_browse()}</span>
      </AppListRow>
    {:else if browseState.type === 'connecting'}
      <p class="app-list-note text-text-muted">
        {m.working_directory_connecting({ name: environmentName })}
      </p>
    {:else if browseState.type === 'loading'}
      <p class="app-list-note text-text-muted">{m.working_directory_loading()}</p>
    {:else if browseState.type === 'failed'}
      <p class="app-list-note text-status-error">{browseState.message}</p>
      <AppListRow
        class="app-list-row"
        radius="menu"
        leadingColor="inherit"
        onclick={() => (browseState = { type: 'closed' })}
      >
        {#snippet leading()}<CornerLeftUp size={14} />{/snippet}
        <span class="block min-w-0 truncate font-medium">{m.common_back()}</span>
      </AppListRow>
    {:else}
      {@const current = browseState}
      {#each current.entries as entry (entry.fileName)}
        <AppListRow
          class="app-list-row"
          radius="menu"
          leadingColor="inherit"
          onclick={() => void loadDirectory(joinDirectoryEntry(current.path, entry.fileName))}
        >
          {#snippet leading()}<Folder size={14} />{/snippet}
          <span class="block min-w-0 truncate font-medium">{entry.fileName}</span>
          {#snippet trailing()}<ChevronRight size={14} />{/snippet}
        </AppListRow>
      {:else}
        <p class="app-list-note text-text-muted">{m.working_directory_empty()}</p>
      {/each}

    {/if}
{/snippet}
