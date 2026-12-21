import type { SessionListItem, WorkspaceItem } from '../types';
import { isOnDeviceExecutor, savedExecutionEnvironmentId } from '../executionProviders/executionEnvironment';

export type MachineWorkspaceGroup = {
  type: 'workspace';
  id: string;
  workspace: WorkspaceItem;
  sessions: SessionListItem[];
};

type MachineGroup = MachineWorkspaceGroup | {
  type: 'unassigned';
  id: string;
  sessions: SessionListItem[];
};

export type MachineId = `machine:${string}`;

export type MachineSessionGroup =
  | { type: 'machine'; id: MachineId; environmentId: string | null; groups: MachineGroup[] }
  | { type: 'unassigned'; id: 'unassigned'; sessions: SessionListItem[] }
  | { type: 'missingProject'; id: 'missing-project'; sessions: SessionListItem[] };

/** 项目归属只读取上游记录的 ID，不能用文件路径推算。 */
export function groupProjectSessions(
  sessions: SessionListItem[],
  projects: WorkspaceItem[],
  appliedEnvironmentId: (threadId: string) => string | undefined,
): MachineSessionGroup[] {
  const machines = new Map<string | null, Extract<MachineSessionGroup, { type: 'machine' }>>();
  const memberGroups = new Map<string, MachineWorkspaceGroup>();
  const unassigned: MachineSessionGroup = { type: 'unassigned', id: 'unassigned', sessions: [] };
  const missingProject: MachineSessionGroup = {
    type: 'missingProject', id: 'missing-project', sessions: [],
  };
  function machineFor(environmentId: string | null) {
    const key = environmentId !== null
      && (environmentId === 'local' || isOnDeviceExecutor(savedExecutionEnvironmentId(environmentId)))
      ? null : environmentId;
    let machine = machines.get(key);
    if (!machine) {
      machine = {
        type: 'machine',
        id: key === null ? 'machine:local' : `machine:${key}`,
        environmentId: key,
        groups: [],
      };
      machines.set(key, machine);
    }
    return machine;
  }
  for (const project of projects) {
    const machine = machineFor(project.environmentId);
    const group: MachineWorkspaceGroup = {
      type: 'workspace', id: `workspace:${project.id}`, workspace: project, sessions: [],
    };
    machine.groups.push(group);
    memberGroups.set(project.id, group);
  }
  for (const session of sessions) {
    if (session.projectId == null) {
      const environmentId = session.primaryEnvironmentId === undefined
        ? appliedEnvironmentId(session.threadId)
        : session.primaryEnvironmentId;
      if (environmentId == null) {
        unassigned.sessions.push(session);
      } else {
        const machine = machineFor(environmentId);
        let group = machine.groups.find((item) => item.type === 'unassigned');
        if (!group) {
          group = { type: 'unassigned', id: `${machine.id}:unassigned`, sessions: [] };
          machine.groups.push(group);
        }
        group.sessions.push(session);
      }
      continue;
    }
    const group = memberGroups.get(session.projectId);
    (group ?? missingProject).sessions.push(session);
  }
  const local = machines.get(null);
  machines.delete(null);
  return [
    ...(local ? [local] : []),
    ...machines.values(),
    ...[unassigned, missingProject].filter((group) => group.sessions.length > 0),
  ];
}
