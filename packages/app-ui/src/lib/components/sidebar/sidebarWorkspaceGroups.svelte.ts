import { untrack } from 'svelte';
import { fromStore } from 'svelte/store';
import type { BridgeClient } from '$lib/appServer';
import { parseExecutionEnvironmentId, type ExecutionEnvironment } from '$lib/executionProviders/executionEnvironment';
import type { ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
import type { ConversationRowStatus } from '$lib/navigation/conversationStatuses.svelte';
import type { SessionListItem, WorkspaceItem } from '$lib/types';
import { groupProjectSessions, type MachineId, type MachineWorkspaceGroup } from '$lib/workspaces/projectGrouping';
import { workspaceEnvironmentLabel } from '$lib/workspaces/workspaceEnvironmentLabel';
import * as m from '$lib/paraglide/messages.js';

type RemoteDevice = {
  environment: Exclude<ExecutionEnvironment, { type: 'local' }>;
  label: string;
  platformOs?: string;
  indicator: 'visible' | 'hidden';
};

/** 树中的一行分组：置顶对话、项目文件夹，或不属于任何项目的对话。 */
export type SidebarTreeGroup =
  | (MachineWorkspaceGroup & {
    title: string;
    remoteDevice: RemoteDevice | null;
  })
  | { type: 'pinned' | 'other'; id: string; title: string; sessions: SessionListItem[] };

/** 切换器里的一台设备，状态只汇总需要注意的任务。 */
export type SidebarMachineOption = {
  id: MachineId;
  environment: ExecutionEnvironment;
  platformOs?: string;
  label: string;
  statuses: SidebarAttentionStatus[];
};

export type SidebarAttentionStatus = Exclude<ConversationRowStatus, 'none'>;

/** 'all' 表示不按设备筛选。 */
export type SidebarMachineSelection = 'all' | MachineId;

const STATUS_ORDER: SidebarAttentionStatus[] = ['pending', 'running', 'unread'];

function orderedStatuses(statuses: Set<ConversationRowStatus>) {
  return STATUS_ORDER.filter((status) => statuses.has(status));
}

export function createSidebarWorkspaceGroups(
  bridge: BridgeClient,
  executionService: ExecutionEnvironmentService,
  options: {
    /** 全部根会话；设备归属不受状态筛选影响，切换器里的设备不会随筛选消失。 */
    sessions: () => SessionListItem[];
    workspaces: () => WorkspaceItem[];
    activeRootId: () => string | null;
    /** 状态筛选命中的根会话；不筛选时为 null。 */
    statusFilterIds: () => ReadonlySet<string> | null;
    statusFor: (threadId: string) => ConversationRowStatus;
  },
) {
  const profileSnapshot = fromStore(executionService.profileSnapshot);
  let workspaceGroupExpansion = $state<Record<string, boolean>>({});
  let selection = $state<SidebarMachineSelection>('all');

  function isWorkspaceGroupExpanded(id: string) {
    return workspaceGroupExpansion[id] ?? true;
  }

  function toggleWorkspaceGroup(id: string) {
    workspaceGroupExpansion = { ...workspaceGroupExpansion, [id]: !isWorkspaceGroupExpanded(id) };
  }

  const entries = $derived(
    groupProjectSessions(options.sessions(), options.workspaces(), (threadId) =>
      bridge.appliedExecutionEnvironmentId(threadId),
    ),
  );
  const labeledEntries = $derived.by(() => {
    const profiles = profileSnapshot.current;
    const connected = executionService.listConnected();
    const connectedById = new Map(connected.map((provider) => [provider.environmentId, provider]));
    return entries.map((entry) => entry.type === 'machine' ? {
      ...entry,
      environment: entry.environmentId === null
        ? { type: 'local' } as const
        : parseExecutionEnvironmentId(entry.environmentId),
      platformOs: entry.environmentId === null ? undefined : connectedById.get(entry.environmentId)?.platformOs,
      label: workspaceEnvironmentLabel(entry.environmentId, profiles, connected),
    } : entry);
  });

  // 这里只筛侧栏任务，不列连接设置：空项目也会占一个设备分组，仅保存 SSH 配置则不会出现。
  const machines = $derived.by((): SidebarMachineOption[] => {
    return labeledEntries.flatMap((entry) => {
      if (entry.type !== 'machine') return [];
      const statuses = new Set<ConversationRowStatus>();
      for (const group of entry.groups) {
        for (const session of group.sessions) statuses.add(options.statusFor(session.threadId));
      }
      return [{
        id: entry.id,
        environment: entry.environment,
        platformOs: entry.platformOs,
        label: entry.label,
        statuses: orderedStatuses(statuses),
      }];
    });
  });

  /** 所选设备被移除后回到全部设备，不保留指向不存在设备的筛选。 */
  const effectiveSelection = $derived<SidebarMachineSelection>(
    machines.length > 1 && machines.some((machine) => machine.id === selection) ? selection : 'all',
  );

  const groups = $derived.by((): SidebarTreeGroup[] => {
    const filterIds = options.statusFilterIds();
    const sessions = options.sessions();
    const visible = (list: SessionListItem[]) =>
      filterIds === null ? list : list.filter((session) => filterIds.has(session.threadId));
    const showRemoteBadge = machines.length > 1 && effectiveSelection === 'all';
    const result: SidebarTreeGroup[] = [];
    const otherIds = new Set<string>();
    let missingProject: SessionListItem[] = [];
    for (const entry of labeledEntries) {
      if (entry.type === 'missingProject') {
        if (effectiveSelection === 'all') missingProject = visible(entry.sessions);
        continue;
      }
      if (entry.type === 'unassigned') {
        if (effectiveSelection === 'all') for (const session of entry.sessions) otherIds.add(session.threadId);
        continue;
      }
      if (effectiveSelection !== 'all' && entry.id !== effectiveSelection) continue;
      for (const group of entry.groups) {
        if (group.type === 'unassigned') {
          for (const session of group.sessions) otherIds.add(session.threadId);
          continue;
        }
        const groupSessions = visible(group.sessions);
        if (filterIds !== null && groupSessions.length === 0) continue;
        result.push({
          ...group,
          sessions: groupSessions,
          title: group.workspace.name,
          remoteDevice: entry.environment.type === 'local' ? null : {
            environment: entry.environment,
            label: entry.label,
            platformOs: entry.platformOs,
            indicator: showRemoteBadge ? 'visible' : 'hidden',
          },
        });
      }
    }
    // 设备不再作为层级，无项目的对话统一放进末尾的「其他对话」，保持原列表顺序。
    const others = visible(sessions.filter((session) => otherIds.has(session.threadId)));
    if (others.length > 0) {
      result.push({ type: 'other', id: 'unassigned', title: m.project_unassigned(), sessions: others });
    }
    if (missingProject.length > 0) {
      result.push({
        type: 'other', id: 'missing-project', title: m.sidebar_project_missing(), sessions: missingProject,
      });
    }
    // 置顶会话移出原分组集中到最前；项目文件夹即使因此变空也保留，便于在其中新建对话。
    const pinned = sessions.filter(
      (session) => session.pinned && result.some((group) => group.sessions.includes(session)),
    );
    if (pinned.length === 0) return result;
    const unpinned = result.flatMap((group): SidebarTreeGroup[] => {
      const rest = group.sessions.filter((session) => !session.pinned);
      if (rest.length === 0 && (group.type !== 'workspace' || filterIds !== null)) return [];
      return [{ ...group, sessions: rest }];
    });
    return [{ type: 'pinned', id: 'pinned', title: m.sidebar_pinned_sessions(), sessions: pinned }, ...unpinned];
  });

  /** 平铺视图同样只显示所选设备的会话，置顶会话排在最前。 */
  const visibleSessions = $derived.by(() => {
    const ids = new Set(groups.flatMap((group) => group.sessions.map((session) => session.threadId)));
    const visible = options.sessions().filter((session) => ids.has(session.threadId));
    return [...visible.filter((session) => session.pinned), ...visible.filter((session) => !session.pinned)];
  });

  /** 未选中设备里等待用户处理的任务；运行中不需要用户介入，不在这里提示。 */
  const hiddenStatuses = $derived.by((): SidebarAttentionStatus[] => {
    if (effectiveSelection === 'all') return [];
    const statuses = new Set<ConversationRowStatus>();
    for (const machine of machines) {
      if (machine.id !== effectiveSelection) for (const status of machine.statuses) statuses.add(status);
    }
    statuses.delete('running');
    return orderedStatuses(statuses);
  });

  const activeGroupId = $derived.by(() => {
    const rootId = options.activeRootId();
    return groups.find((group) => group.sessions.some((item) => item.threadId === rootId))?.id ?? null;
  });
  $effect(() => {
    const id = activeGroupId;
    if (id === null) return;
    untrack(() => {
      if (!isWorkspaceGroupExpanded(id)) workspaceGroupExpansion = { ...workspaceGroupExpansion, [id]: true };
    });
  });

  return {
    get groups() {
      return groups;
    },
    get visibleSessions() {
      return visibleSessions;
    },
    /** 只有一台设备时不需要切换器。 */
    get machines() {
      return machines.length > 1 ? machines : [];
    },
    get selection() {
      return effectiveSelection;
    },
    get hiddenStatuses() {
      return hiddenStatuses;
    },
    select(next: SidebarMachineSelection) {
      selection = next;
    },
    isExpanded: isWorkspaceGroupExpanded,
    toggle: toggleWorkspaceGroup,
  };
}
