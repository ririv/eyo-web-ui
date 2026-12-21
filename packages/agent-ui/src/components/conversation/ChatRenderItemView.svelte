<!-- 根据 ChatRenderItem 的联合类型分发具体视图，并以统一布局单元隔离内部 DOM 结构。 -->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { type ChatRenderItem, ChatRenderItemType } from '../../model/index.js';
  import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown/index.js';
  import MarkdownContent from '../markdown/MarkdownContent.svelte';
  import PlanEventView from '../agent-events/PlanEventView.svelte';
  import ImageGenerationEventView from '../agent-events/ImageGenerationEventView.svelte';
  import ImageViewEventView from '../agent-events/ImageViewEventView.svelte';
  import ToolOutputImage from '../agent-events/attachments/ToolOutputImage.svelte';
  import ReasoningEventView from '../agent-events/ReasoningEventView.svelte';
  import UserMessageContent from '../turn/UserMessageContent.svelte';
  import UserInputAnswerBubble from '../turn/UserInputAnswerBubble.svelte';
  import AgentMessageContent from '../turn/AgentMessageContent.svelte';
  import ExecEventView from '../agent-events/ExecEventView.svelte';
  import FileChangeEventView from '../agent-events/FileChangeEventView.svelte';
  import McpToolEventView from '../agent-events/McpToolEventView.svelte';
  import ClientToolEventView from '../agent-events/ClientToolEventView.svelte';
  import CollabToolEventView from '../agent-events/CollabToolEventView.svelte';
  import WebSearchEventView from '../agent-events/WebSearchEventView.svelte';
  import HookRunEventView from '../agent-events/HookRunEventView.svelte';
  import GuardianReviewEventView from '../agent-events/GuardianReviewEventView.svelte';
  import ContextCompactionEventView from '../conversation-events/ContextCompactionEventView.svelte';
  import ConversationStatusDivider from '../conversation-events/ConversationStatusDivider.svelte';
  import { SvgIcon } from '@ririv/icons';
  import RequestUserInputEventView from '../agent-events/RequestUserInputEventView.svelte';
  import SleepEventView from '../agent-events/SleepEventView.svelte';
  import { AGENT_EVENT_SCOPE_CLASS, AGENT_EVENT_LINE_CLASS } from '../agent-events/styles.js';
  import ChatFlowItem from './ChatFlowItem.svelte';
  import IncomingConversationQuestion from './IncomingConversationQuestion.svelte';
  import { useConversationInsertion } from './conversationInsertion.js';
  import type { MarkdownStreamFrame } from '../markdown/markdownGrowth.js';
  import { userInputAnswerRows } from '../../presentation/userInputAnswerRows.js';
  import * as m from '../../paraglide/messages.js';
  import type { PreserveElementPosition } from './preserveElementPosition.js';
  import { agentEventDefaultsExpanded } from './agentEventDisclosure.js';
  import { provideAgentEventActivity } from '../agent-events/agentEventActivity.js';

  let {
    item,
    onEdit,
    isEditing = false,
    onOpenThread,
    onPreserveElementPosition,
  }: {
    item: ChatRenderItem;
    onEdit?: (bubble: HTMLElement) => void;
    isEditing?: boolean;
    onOpenThread?: (threadId: string) => void;
    onPreserveElementPosition?: PreserveElementPosition;
  } = $props();
  provideAgentEventActivity(() => item);

  let markdownBlocks = $state<MarkdownBlock[]>([]);
  let markdownStreamFrame = $state<MarkdownStreamFrame>();
  const insertion = useConversationInsertion();

  const markdownPresenter = new MarkdownStreamPresenter(({ blocks }) => {
    markdownBlocks = blocks;
  });

  onDestroy(() => {
    markdownPresenter.dispose();
  });

  const itemKey = $derived(`${item.type}:${item.data.id}`);
  type Disclosure = { type: 'default' } | { type: 'expanded' | 'collapsed'; itemKey: string };
  let disclosure = $state<Disclosure>({ type: 'default' });
  let flowItem = $state<HTMLDivElement>();
  let defaultExpanded = $state(untrack(() => agentEventDefaultsExpanded(item)));
  const hasExplicitDisclosure = $derived(disclosure.type !== 'default' && disclosure.itemKey === itemKey);
  const expanded = $derived(
    hasExplicitDisclosure ? disclosure.type === 'expanded' : defaultExpanded,
  );

  // 默认状态变化引发收起时同样锚住标题，避免改变当前阅读位置。
  $effect.pre(() => {
    const next = agentEventDefaultsExpanded(item);
    untrack(() => {
      if (next === defaultExpanded) return;
      const update = () => (defaultExpanded = next);
      const header = flowItem?.querySelector<HTMLElement>('.chat-agent-event-row[aria-expanded]');
      if (!next && !hasExplicitDisclosure && header && onPreserveElementPosition) {
        onPreserveElementPosition(header, update, 'disclosure-close');
      } else {
        update();
      }
    });
  });

  function toggleDisclosure(event: MouseEvent) {
    const wasOpen = expanded;
    const next: Disclosure = { type: wasOpen ? 'collapsed' : 'expanded', itemKey };
    const update = () => (disclosure = next);
    if (onPreserveElementPosition) {
      // 像「工作过程」一样锚住被点的标题，详情增长不触发贴底滚动。
      onPreserveElementPosition(
        event.currentTarget as HTMLButtonElement,
        update,
        wasOpen ? 'disclosure-close' : 'disclosure-open',
      );
    } else {
      update();
    }
  }

  function isTextualItem(current: ChatRenderItem) {
    return (
      current.type === ChatRenderItemType.UserMessage ||
      current.type === ChatRenderItemType.AgentMessage ||
      current.type === ChatRenderItemType.Reasoning ||
      current.type === ChatRenderItemType.ProposedPlan
    );
  }

  const copyText = $derived(
    item.type === ChatRenderItemType.ProposedPlan ? item.data.text
      : item.type === ChatRenderItemType.Reasoning
        ? (item.data.content.trim() ? item.data.content : item.data.summary.join('\n\n'))
        : isTextualItem(item) ? item.data.content : '',
  );

  const shouldRenderItem = $derived(
    item.type !== ChatRenderItemType.Reasoning ||
      item.data.isStreaming ||
      item.data.timing !== undefined ||
      copyText.trim().length > 0,
  );

  $effect(() => {
    if (!isTextualItem(item)) {
      markdownPresenter.reset();
      markdownBlocks = [];
      return;
    }

    const input = {
      itemKey,
      content: copyText,
      streaming:
        item.type === ChatRenderItemType.AgentMessage || item.type === ChatRenderItemType.Reasoning
          ? item.data.isStreaming
          : false,
    };
    markdownPresenter.update(input);
    if (item.type === ChatRenderItemType.AgentMessage) markdownStreamFrame = input;
  });

  function messageTurnStartedAtMs(current: ChatRenderItem) {
    if (current.type === ChatRenderItemType.UserMessage) {
      return current.data.turnStartedAtMs ?? null;
    }
    return null;
  }

  function agentEventScopeClass(current: ChatRenderItem): string {
    switch (current.type) {
      case ChatRenderItemType.Reasoning:
        return AGENT_EVENT_SCOPE_CLASS.reasoning;
      case ChatRenderItemType.Exec:
        return AGENT_EVENT_SCOPE_CLASS.exec;
      case ChatRenderItemType.FileChange:
        return AGENT_EVENT_SCOPE_CLASS.file;
      case ChatRenderItemType.McpToolCall:
        return AGENT_EVENT_SCOPE_CLASS.mcp;
      case ChatRenderItemType.CollabToolCall:
        return AGENT_EVENT_SCOPE_CLASS.collab;
      case ChatRenderItemType.WebSearch:
        return AGENT_EVENT_SCOPE_CLASS.web;
      case ChatRenderItemType.HookRun:
        return AGENT_EVENT_SCOPE_CLASS.hook;
      case ChatRenderItemType.PlanUpdate:
        return AGENT_EVENT_SCOPE_CLASS.plan;
      case ChatRenderItemType.ImageView:
      case ChatRenderItemType.ImageGeneration:
        return AGENT_EVENT_SCOPE_CLASS.image;
      case ChatRenderItemType.RequestUserInput:
        return AGENT_EVENT_SCOPE_CLASS.question;
      case ChatRenderItemType.Sleep:
        return AGENT_EVENT_SCOPE_CLASS.wait;
      case ChatRenderItemType.ClientToolCall:
      case ChatRenderItemType.UserMessage:
      case ChatRenderItemType.IncomingConversationQuestion:
      case ChatRenderItemType.ParentAgentTask:
      case ChatRenderItemType.AgentMessage:
      case ChatRenderItemType.TurnFailure:
      case ChatRenderItemType.GuardianReview:
      case ChatRenderItemType.ProposedPlan:
      case ChatRenderItemType.ContextCompaction:
      case ChatRenderItemType.ModelSwitch:
        return '';
    }

    const exhaustive: never = current;
    return exhaustive;
  }

  const turnStartedAtMs = $derived(messageTurnStartedAtMs(item));
  const eventScopeClass = $derived(agentEventScopeClass(item));
  const answerRows = $derived(
    item.type === ChatRenderItemType.RequestUserInput ? userInputAnswerRows(item.data) : [],
  );
</script>

{#if shouldRenderItem}
  <ChatFlowItem bind:element={flowItem} class={eventScopeClass} takeInsertionBatch={() => insertion?.take(itemKey)}>
    {#if item.type === ChatRenderItemType.IncomingConversationQuestion}
      <IncomingConversationQuestion question={item.data} />
    {:else if item.type === ChatRenderItemType.ParentAgentTask}
      <div class="flex w-full justify-end" data-parent-agent-task>
        <div class="min-w-0 max-w-[90%] space-y-1">
          <p class="chat-caption-text pe-1 text-right text-text-tertiary">{m.chat_parent_agent_task()}</p>
          <p class="chat-body-text selectable-content rounded-control bg-surface-active px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-text-primary">{item.data.text}</p>
        </div>
      </div>
    {:else if item.type === ChatRenderItemType.TurnFailure}
      <div class="selectable-content min-w-0 text-sm">
        <p class="font-medium text-danger">{m.chat_turn_failed()}</p>
        {#if item.data.message}
          <p class="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-text-secondary">{item.data.message}</p>
        {/if}
      </div>
    {:else if item.type === ChatRenderItemType.UserMessage || item.type === ChatRenderItemType.AgentMessage || item.type === ChatRenderItemType.ProposedPlan}
      {#if item.type === ChatRenderItemType.UserMessage}
        <UserMessageContent {copyText} timeMs={turnStartedAtMs} {onEdit} {isEditing}>
          {#if item.data.imageUrls?.length}
            <div class="space-y-2" data-user-message-images>
              {#each item.data.imageUrls as src, index (index)}
                {#key src}<ToolOutputImage {src} />{/key}
              {/each}
            </div>
          {/if}
          {#if item.data.content}
            <MarkdownContent
              blocks={markdownBlocks}
              class="prose max-w-none break-words dark:prose-invert"
            />
          {/if}
          {#if item.data.delivery === 'steer-unconfirmed'}
            <p role="status" class="mt-1 text-xs text-text-muted">{m.chat_steer_not_confirmed()}</p>
          {/if}
        </UserMessageContent>
      {:else}
        <AgentMessageContent>
          <MarkdownContent
            blocks={markdownBlocks}
            streamFrame={markdownStreamFrame}
            class="prose max-w-none break-words dark:prose-invert"
          />
        </AgentMessageContent>
      {/if}
    {:else}
      {#if item.type === ChatRenderItemType.Reasoning}
        <ReasoningEventView
          blocks={markdownBlocks}
          timing={item.data.timing}
          {expanded}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.Exec}
        <ExecEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.FileChange}
        <FileChangeEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.McpToolCall}
        <McpToolEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.ClientToolCall}
        <ClientToolEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.CollabToolCall}
        <CollabToolEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
          {onOpenThread}
        />
      {:else if item.type === ChatRenderItemType.WebSearch}
        <WebSearchEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.HookRun}
        <HookRunEventView
          data={item.data}
          {expanded}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.GuardianReview}
        <GuardianReviewEventView data={item.data} />
      {:else if item.type === ChatRenderItemType.PlanUpdate}
        <PlanEventView
          data={item.data}
          {expanded}
          lineClass={AGENT_EVENT_LINE_CLASS}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.ImageGeneration}
        <ImageGenerationEventView
          item={item.data}
          {expanded}
          onToggle={toggleDisclosure}
        />
      {:else if item.type === ChatRenderItemType.RequestUserInput}
        <div class="flex min-w-0 flex-col gap-2">
          <RequestUserInputEventView
            data={item.data}
            {expanded}
            lineClass={AGENT_EVENT_LINE_CLASS}
            onToggle={toggleDisclosure}
          />
          {#if answerRows.length > 0}
            <UserInputAnswerBubble rows={answerRows} />
          {/if}
        </div>
      {:else if item.type === ChatRenderItemType.Sleep}
        <SleepEventView data={item.data} lineClass={AGENT_EVENT_LINE_CLASS} />
      {:else if item.type === ChatRenderItemType.ImageView}
        <ImageViewEventView item={item.data} {expanded} onToggle={toggleDisclosure} />
      {:else if item.type === ChatRenderItemType.ContextCompaction}
        <ContextCompactionEventView item={item.data} />
      {:else if item.type === ChatRenderItemType.ModelSwitch}
        {@const icon = item.data.icon}
        {#snippet providerIcon()}
          {#if icon?.type === 'image'}
            <img src={icon.src} width={14} height={14} alt="" aria-hidden="true" draggable={false} />
          {:else if icon?.type === 'mask'}
            <SvgIcon src={icon.src} size={14} />
          {/if}
        {/snippet}
        <ConversationStatusDivider
          label={item.data.modelName
            ? m.chat_model_switched_to({ model: item.data.modelName })
            : m.chat_model_switched()}
          icon={icon ? providerIcon : undefined}
        />
      {/if}
    {/if}
  </ChatFlowItem>
{/if}
