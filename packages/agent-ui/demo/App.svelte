<script lang="ts">
  import ImageViewer from '@ririv/plugin-image-preview/viewer';
  import { setImagePreviewLocale } from '@ririv/plugin-image-preview/locale';
  import {
    ApprovalCard,
    MessageList,
    provideConversationDisclosure,
    QueuedUserTurns,
    setAgentUiHost,
    setAgentUiLocale,
    TaskTrack,
    type AgentUiLocale,
    type AgentTurnRunningStatus,
  } from '../src/index';
  import {
    DEMO_APPROVAL,
    DEMO_BACKGROUND_TASKS,
    DEMO_ITEMS,
    DEMO_PLAN,
    DEMO_QUEUED_TURNS,
    DEMO_SUBAGENTS,
  } from './fixtures';

  setAgentUiHost({
    imagePreview: () => ImageViewer,
    openExternalUrl: (url) => {
      window.open(url, '_blank', 'noopener');
    },
    // 演示环境没有本地文件服务，原样返回路径即可。
    localFileUrl: async (path) => ({ url: path }),
  });
  provideConversationDisclosure();

  let dark = $state(false);
  const initialLocale: AgentUiLocale = 'zh';
  setAgentUiLocale(initialLocale);
  setImagePreviewLocale(initialLocale);
  let locale = $state<AgentUiLocale>(initialLocale);
  let running = $state(false);
  let showApproval = $state(true);
  let viewportHeight = $state(window.innerHeight);
  let log = $state<string[]>([]);

  const runningStatus: AgentTurnRunningStatus = { type: 'processing', title: null };

  $effect(() => {
    document.documentElement.classList.toggle('dark', dark);
  });

  // 文案由 paraglide 在模块级读取语言；切换后重建组件树以重新渲染。
  let renderKey = $state(0);
  function toggleLocale() {
    locale = locale === 'zh' ? 'en' : 'zh';
    setAgentUiLocale(locale);
    setImagePreviewLocale(locale);
    renderKey += 1;
  }

  function record(event: string) {
    log = [event, ...log].slice(0, 5);
  }

  function preserveElementPosition(_element: HTMLElement | null, update: () => void) {
    update();
  }
</script>

<svelte:window bind:innerHeight={viewportHeight} />

<div class="flex h-full flex-col">
  <header class="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2 text-xs">
    <strong class="mr-auto text-sm">@ririv/agent-ui demo</strong>
    <button class="demo-toggle" type="button" onclick={() => (dark = !dark)}>
      {dark ? 'Light' : 'Dark'}
    </button>
    <button class="demo-toggle" type="button" onclick={toggleLocale}>
      {locale === 'zh' ? 'English' : '中文'}
    </button>
    <button class="demo-toggle" type="button" onclick={() => (running = !running)}>
      {running ? 'Stop running' : 'Simulate running'}
    </button>
    <button class="demo-toggle" type="button" onclick={() => (showApproval = !showApproval)}>
      {showApproval ? 'Hide approval' : 'Show approval'}
    </button>
  </header>

  {#key renderKey}
    <main class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex w-full max-w-3xl flex-col pb-6">
        <MessageList
          items={DEMO_ITEMS}
          threadId="thread-main"
          {running}
          activeTurnId={running ? 'demo-turn' : null}
          {runningStatus}
          onOpenThread={(threadId) => record(`open thread ${threadId}`)}
          onPreserveElementPosition={preserveElementPosition}
        >
          <QueuedUserTurns
            entries={DEMO_QUEUED_TURNS}
            onManage={(id) => record(`manage ${id}`)}
            onRemove={(id) => record(`remove ${id}`)}
            onSteer={(id) => record(`steer ${id}`)}
          />
        </MessageList>
      </div>
    </main>

    <footer class="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-2 px-4 pb-4">
      <!-- 任务轨道锚在容器上沿之外（bottom-full），宿主需要为它预留轨道高度。 -->
      <div class="relative mt-[var(--app-task-track-height)]">
        <TaskTrack
          threadId="thread-main"
          plan={DEMO_PLAN}
          subagents={DEMO_SUBAGENTS}
          tasks={DEMO_BACKGROUND_TASKS}
          onOpenThread={(threadId) => record(`open thread ${threadId}`)}
          onCleanBackgroundTasks={() => record('clean background tasks')}
          onStopBackgroundTask={(id) => record(`stop ${id}`)}
        />
      </div>
      {#if showApproval}
        <ApprovalCard
          {viewportHeight}
          approval={DEMO_APPROVAL}
          remainingRequests={1}
          onApprove={(actionId) => record(`approve ${actionId ?? 'default'}`)}
          onDeny={() => record('deny')}
        />
      {/if}
      {#if log.length > 0}
        <ol class="font-mono text-[11px] text-text-muted" aria-label="Callback log">
          {#each log as entry, index (index)}
            <li>{entry}</li>
          {/each}
        </ol>
      {/if}
    </footer>
  {/key}
</div>

<style>
  .demo-toggle {
    border-radius: var(--radius-control);
    background: var(--color-surface-muted);
    padding: 0.25rem 0.625rem;
    color: var(--color-text-secondary);
  }
</style>
