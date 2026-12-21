import type { Project } from '@ririv/codex-api/generated/v2/Project';
import { projectItem } from '../../../appServer/api/projects';
import { MOCK_REMOTE_WORKSPACE } from '../fixtures/remoteWorkspace';

export const MOCK_PROJECT_ID = 'mock-project-folders';

export class MockProjects {
  private projects = new Map<string, Project>();
  private sequence = 0;

  constructor() {
    const path = '/sdcard/Folders/workspace';
    this.save(MOCK_PROJECT_ID, {
      name: 'Folders',
      roots: [{ path }, { path: '/sdcard/Folders/playground' }],
      metadata: { 'infinity.environmentId': 'local', 'infinity.defaultRoot': path },
    });
    this.save(MOCK_REMOTE_WORKSPACE.projectId, {
      name: MOCK_REMOTE_WORKSPACE.name,
      roots: [{ path: MOCK_REMOTE_WORKSPACE.root }],
      metadata: {
        'infinity.environmentId': MOCK_REMOTE_WORKSPACE.environmentId,
        'infinity.defaultRoot': MOCK_REMOTE_WORKSPACE.root,
      },
    });
  }

  read(id: string): Project {
    const project = this.projects.get(id);
    if (!project) throw new Error('项目已不存在');
    return project;
  }

  handle(method: string, params: Record<string, unknown>) {
    const id = String(params.projectId ?? '');
    switch (method) {
      case 'project/list': return { data: [...this.projects.values()], nextCursor: null };
      case 'project/read': return { project: this.read(id) };
      case 'project/create': return { project: this.save(`mock-project-${++this.sequence}`, params) };
      case 'project/update': return { project: this.save(id, params, this.read(id)) };
      case 'project/delete':
        this.read(id);
        this.projects.delete(id);
        return {};
      default: throw new Error('不支持这个 Mock 项目操作');
    }
  }

  private save(id: string, params: Record<string, unknown>, previous?: Project) {
    const now = Math.floor(Date.now() / 1000);
    const project: Project = {
      id,
      name: (params.name as string | undefined) ?? previous?.name ?? '',
      roots: (params.roots as Project['roots'] | undefined) ?? previous?.roots ?? [],
      metadata: (params.metadata as Project['metadata'] | undefined) ?? previous?.metadata ?? {},
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      recencyAt: previous?.recencyAt ?? null,
    };
    projectItem(project);
    this.projects.set(id, project);
    return project;
  }
}
