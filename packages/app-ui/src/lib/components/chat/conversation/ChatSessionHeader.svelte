<script lang="ts">
  import { getContext, type ComponentProps } from 'svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { pendingSessionAction, sessionActionItems } from '$lib/navigation/sessionActions';
  import { allowsDirectInput } from '$lib/subagents/directInput';
  import { McpServerState, type SessionStatePayload, type WorkspaceItem } from '$lib/types';
  import ContextUsageIndicator from '../input/context/ContextUsageIndicator.svelte';
  import { describeContextUsage, type ContextUsagePlacement } from '../input/context/contextUsage';
  import ChatHeader from './ChatHeader.svelte';

  let {
    session,
    activeSessionId,
    breadcrumbs,
    workspaces,
    contextUsagePlacement,
    onOpenThread,
    onOpenSidebar,
    rightPanel,
    rightPanelGestureTarget,
    onCompact,
  }: Pick<ComponentProps<typeof ChatHeader>,
    'breadcrumbs' | 'onOpenThread' | 'onOpenSidebar' | 'rightPanel' | 'rightPanelGestureTarget'
  > & {
    session: SessionStatePayload;
    activeSessionId: string | null;
    workspaces: WorkspaceItem[];
    contextUsagePlacement: ContextUsagePlacement;
    onCompact: () => void;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const sessionItem = $derived(session.sessionItem);
  const tokenUsage = $derived(session.tokenUsage);
  const mcpStartupStatus = $derived(session.mcpStartupStatus);
  const showMcpStatus = $derived(
    Object.values(mcpStartupStatus ?? {}).some(
      (status) => status.state === McpServerState.Starting || status.state === McpServerState.Failed,
    ),
  );
  const actions = $derived(sessionActionItems(bridge, sessionItem));
  const projectName = $derived(workspaces.find((project) => project.id === sessionItem.projectId)?.name);
  const hasContextUsageMenu = $derived(
    contextUsagePlacement === 'session-menu' && !!tokenUsage && allowsDirectInput(sessionItem),
  );
  let contextUsageThreadId = $state<string | null>(null);

  $effect(() => {
    if (!hasContextUsageMenu || activeSessionId !== contextUsageThreadId) contextUsageThreadId = null;
  });

  function openContextUsage() {
    contextUsageThreadId = activeSessionId;
  }
</script>

<ChatHeader
  {breadcrumbs}
  {onOpenThread}
  {onOpenSidebar}
  {rightPanel}
  {rightPanelGestureTarget}
  mcpStartupStatus={showMcpStatus ? mcpStartupStatus : null}
  environmentConnection={session.environmentConnection ?? null}
  onReconnectEnvironment={() => bridge.reconnectThreadExecutionEnvironment(sessionItem.threadId)}
  sessionActions={actions}
  sessionProgress={pendingSessionAction(bridge, sessionItem.threadId)}
  {projectName}
  contextUsageMenu={hasContextUsageMenu && tokenUsage
    ? { ...describeContextUsage(tokenUsage), open: openContextUsage }
    : undefined}
  className="absolute inset-x-0 top-0"
/>
{#if hasContextUsageMenu}
  <ContextUsageIndicator
    {tokenUsage}
    presentation={{
      type: 'sheet',
      open: contextUsageThreadId !== null && contextUsageThreadId === activeSessionId,
      onClose: () => (contextUsageThreadId = null),
    }}
    {onCompact}
  />
{/if}
