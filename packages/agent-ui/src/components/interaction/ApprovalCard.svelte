<script lang="ts">
  import type { Snippet } from 'svelte';
  import RequestCard from './RequestCard.svelte';
  import RequestCardButton from './RequestCardButton.svelte';
  import ApprovalPermissionSummary from './ApprovalPermissionSummary.svelte';
  import FileChangeDiffViewer from '../agent-events/FileChangeDiffViewer.svelte';
  import * as m from '../../paraglide/messages.js';
  import { ChevronDown, ChevronRight, Hand } from '@lucide/svelte';
  import { highlightShellCommand } from '../../presentation/shellCommandHighlight.js';
  import { commandActionDetail, commandActionLabel } from '../../presentation/commandActions.js';
  import { ApprovalKind, type FileChangeEntry, type PendingApproval } from '../../model/index.js';
  import { describeApproval } from '../../presentation/interactionForms.js';

  let {
    remainingRequests = 0,
    approval,
    patchSummary,
    viewportHeight,
    feedback,
    onDeny,
    onApprove,
  }: {
    remainingRequests?: number;
    approval: PendingApproval;
    patchSummary?: { lines: string[]; waiting: string; changes: FileChangeEntry[]; diffLabel: string };
    viewportHeight: number;
    feedback?: Snippet;
    onDeny: () => void;
    onApprove: (actionId?: string) => void;
  } = $props();

  const { title, options: availableOptions, execution, permissions } = $derived(describeApproval(approval));
  const options = $derived(
    patchSummary?.lines.length === 0
      ? availableOptions.filter(({ intent }) => intent !== 'approve')
      : availableOptions,
  );

  /** 只有第一个批准选项是主操作，其余选项退为次要，避免多个同色按钮争夺注意力。 */
  let detailsOpen = $state(false);
  let patchDiffOpen = $state(false);
  let patchDiffMounted = $state(false);
  const detailsId = $props.id();
  const patchDiffId = `${detailsId}-patch`;

  const primaryOptionId = $derived(options.find((option) => option.intent === 'approve')?.id);

  function buttonVariant(id: string, intent: 'approve' | 'deny' | 'cancel') {
    if (id === primaryOptionId) return 'primary';
    return intent === 'approve' ? 'secondary' : 'quiet';
  }

  /** 命令默认折叠到几行，超出时才提供展开入口。 */
  let commandExpanded = $state(false);
  let commandOverflows = $state(false);
  // 展开时用实际内容高度作为 max-height 终点，让高度变化可以过渡。
  let commandFullHeight = $state(0);

  function measureCommand(node: HTMLElement) {
    const update = () => {
      commandFullHeight = node.scrollHeight;
      if (!commandExpanded) commandOverflows = node.scrollHeight > node.clientHeight + 1;
    };
    update();
    // 不支持 ResizeObserver 的环境只做一次初始测量。
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }

  // 只有执行审批的命令是 Shell；其他类型保持纯文本，不做语言猜测。
  const highlightedCommand = $derived(
    execution === null || !execution.command.trim()
      ? null
      : approval.kind === ApprovalKind.Exec
        ? highlightShellCommand(execution.command)
        : { type: 'plain' as const, code: execution.command },
  );

  function handleOption(id: string, intent: 'approve' | 'deny' | 'cancel') {
    // 服务端选项携带精确决策；「以后阻止主机」不能被降成单次拒绝。
    if (approval.options?.length) {
      onApprove(id);
      return;
    }
    if (intent === 'deny') {
      onDeny();
      return;
    }
    onApprove(id);
  }
</script>

{#snippet disclosure(label: string, open: boolean, id: string, toggle: () => void, content: Snippet)}
  <button
    type="button"
    class="flex items-center gap-1 rounded-md transition-colors select-none hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent"
    aria-expanded={open}
    aria-controls={id}
    onclick={toggle}
  >
    <ChevronRight
      size={14}
      class="transition-transform duration-300 motion-reduce:transition-none {open ? 'rotate-90' : ''}"
    />
    {label}
  </button>
  <!-- 行高从 0fr 过渡到 1fr，按实际内容高度展开。 -->
  <div
    {id}
    class="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none {open
      ? 'grid-rows-[1fr]'
      : 'grid-rows-[0fr]'}"
    aria-hidden={!open}
    inert={!open}
  >
    <div class="min-h-0 min-w-0 overflow-hidden">
      {@render content()}
    </div>
  </div>
{/snippet}

<RequestCard
  {title}
  icon={Hand}
  iconClass="text-warning"
  {remainingRequests}
  {viewportHeight}
  {feedback}
  actionColumns={options.length > 2 ? 1 : 2}
>
  <div class="flex flex-col gap-2.5">
    {#if approval.reason}
      <p class="text-[14px] leading-relaxed text-text-primary">{approval.reason}</p>
    {/if}

    {#if approval.networkHost}
      <div
        class="rounded-xl bg-surface-inset px-3 py-2 text-[13px] break-all text-text-primary"
      >
        {m.approval_network({ host: approval.networkHost })}
      </div>
    {/if}

    {#if patchSummary}
      {#if patchSummary.lines.length}
        <ul class="flex flex-col gap-1 text-sm text-text-secondary">
          {#each patchSummary.lines as line}
            <li class="break-all">{line}</li>
          {/each}
        </ul>
        <div class="text-sm text-text-secondary">
          {#snippet diffContent()}
            {#if patchDiffMounted && patchSummary}
              <div class="pt-1.5">
                <FileChangeDiffViewer changes={patchSummary.changes} mode="summary" />
              </div>
            {/if}
          {/snippet}
          {@render disclosure(patchSummary.diffLabel, patchDiffOpen, patchDiffId, () => {
            // 首次展开才渲染差异；收起时保留内容供动画裁切。
            patchDiffMounted = true;
            patchDiffOpen = !patchDiffOpen;
          }, diffContent)}
        </div>
      {:else}
        <p class="text-sm text-text-secondary">{patchSummary.waiting}</p>
      {/if}
    {:else if highlightedCommand}
      <div class="rounded-xl border border-border-subtle bg-[var(--color-code-background)]">
        <pre
          use:measureCommand
          class="overflow-hidden px-3 py-2.5 font-mono text-[12px] leading-[1.6] break-all whitespace-pre-wrap text-text-primary transition-[max-height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none {commandOverflows &&
          !commandExpanded
            ? 'mask-b-from-60%'
            : ''}"
          style:max-height={commandExpanded
            ? `${commandFullHeight}px`
            : 'calc(1.6em * 5 + 1.25rem)'}>{#if highlightedCommand.type === 'highlighted'}<code
              class="hljs !bg-transparent !p-0">{@html highlightedCommand.html}</code
            >{:else}{highlightedCommand.code}{/if}</pre>
        {#if commandOverflows}
          <button
            type="button"
            class="flex w-full items-center gap-0.5 rounded-b-xl px-3 pb-2 text-[12px] font-medium text-accent transition-opacity hover:opacity-80"
            aria-expanded={commandExpanded}
            onclick={() => (commandExpanded = !commandExpanded)}
          >
            {commandExpanded ? m.approval_command_collapse() : m.approval_command_expand()}
            <ChevronDown
              size={14}
              class="transition-transform duration-300 motion-reduce:transition-none {commandExpanded
                ? 'rotate-180'
                : ''}"
            />
          </button>
        {/if}
      </div>
    {/if}

    {#if approval.grantRoot}
      <div class="text-[12px] break-all text-text-secondary">
        {m.approval_grant_root({ path: approval.grantRoot })}
      </div>
    {/if}

    {#if permissions.length}
      {#key approval.id}
        <ApprovalPermissionSummary groups={permissions} />
      {/key}
    {/if}

    {#if execution && (execution.cwd || execution.actions.length || execution.launchCommand)}
      <div class="text-[12px] text-text-secondary">
        {#snippet executionDetails()}
          {#if execution}
            <div class="flex flex-col gap-1 pt-1.5 pl-[18px]">
              {#if execution.cwd}
                <div class="break-all">{m.approval_cwd({ path: execution.cwd })}</div>
              {/if}
              {#if execution.launchCommand}
                <div>{m.approval_launch_command()}</div>
                <pre class="selectable-content rounded-lg bg-[var(--color-code-background)] px-3 py-2 font-mono break-all whitespace-pre-wrap text-text-primary">{execution.launchCommand}</pre>
              {/if}
              {#each execution.actions as action, index (`${index}:${commandActionDetail(action)}`)}
                <div class="flex min-w-0 items-baseline gap-2">
                  <span class="shrink-0">{commandActionLabel(action)}</span>
                  <span class="min-w-0 font-mono break-all text-text-primary">
                    {commandActionDetail(action)}
                  </span>
                </div>
              {/each}
            </div>
          {/if}
        {/snippet}
        {@render disclosure(m.approval_details(), detailsOpen, detailsId, () => (detailsOpen = !detailsOpen), executionDetails)}
      </div>
    {/if}
  </div>

  {#snippet actions()}
    {#each options as option (option.id)}
      {#snippet preview()}
        <div class="space-y-1 text-xs">
          <div>{option.label}</div>
          <code class="block whitespace-pre-wrap">{option.code}</code>
        </div>
      {/snippet}
      <RequestCardButton
        variant={buttonVariant(option.id, option.intent)}
        icon={option.icon}
        title={option.code ? undefined : option.label}
        preview={option.code ? preview : undefined}
        onclick={() => handleOption(option.id, option.intent)}
      >
        <!-- 次要选项单行截断，长按可看完整的命令前缀。 -->
        <span
          class="min-w-0 {option.id === primaryOptionId
            ? 'break-words whitespace-normal'
            : 'truncate'}"
          >{option.label}{#if option.code}
            <code
              class="ml-1 rounded-md bg-surface-selected px-1.5 py-0.5 font-mono text-[12px] font-normal"
              >{option.code}</code
            >{/if}</span
        >
      </RequestCardButton>
    {/each}
  {/snippet}
</RequestCard>
