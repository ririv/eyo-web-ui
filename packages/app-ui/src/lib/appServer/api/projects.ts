import type { Project } from '@ririv/codex-api/generated/v2/Project';
import type { ProjectListResponse } from '@ririv/codex-api/generated/v2/ProjectListResponse';
import type { BaseClient } from '../base-client';
import { randomId } from '@ririv/shared-kit';
import { savedExecutionEnvironmentId } from '$lib/executionProviders/executionEnvironment';

const ENVIRONMENT = 'infinity.environmentId';
const DEFAULT_ROOT = 'infinity.defaultRoot';

export type ProjectSettings = {
  name: string;
  environmentId: string | null;
  path: string;
  roots: string[];
};

export type ProjectItem = ProjectSettings & { id: string };

export function projectItem(project: Project): ProjectItem {
  const path = project.metadata[DEFAULT_ROOT];
  const environmentId = project.metadata[ENVIRONMENT];
  const roots = project.roots.map((root) => root.path);
  if (!environmentId || !path || !roots.includes(path)) {
    throw new Error('项目没有有效的执行环境或默认目录');
  }
  return {
    id: project.id,
    name: project.name,
    environmentId: environmentId === 'local' ? null : savedExecutionEnvironmentId(environmentId),
    path,
    roots,
  };
}

function settingsParams(settings: ProjectSettings) {
  return {
    name: settings.name.trim(),
    roots: settings.roots.map((path) => ({ path })),
    metadata: {
      [ENVIRONMENT]: settings.environmentId ?? 'local',
      [DEFAULT_ROOT]: settings.path,
    },
  };
}

export function createProjectsApi(client: BaseClient) {
  return {
    async readProject(projectId: string) {
      const result = await client.rpc<{ project: Project }>('project/read', { projectId });
      return projectItem(result.project);
    },
    async listProjects(): Promise<ProjectItem[]> {
      const projects: ProjectItem[] = [];
      let cursor: string | null = null;
      do {
        const page: ProjectListResponse = await client.rpc('project/list', { cursor, limit: 100 });
        projects.push(...page.data.map(projectItem));
        cursor = page.nextCursor;
      } while (cursor !== null);
      return projects;
    },
    async createProject(settings: ProjectSettings) {
      const result = await client.rpc<{ project: Project }>('project/create', {
        ...settingsParams(settings),
        idempotencyKey: randomId(),
      });
      return projectItem(result.project);
    },
    async updateProject(project: ProjectItem) {
      const result = await client.rpc<{ project: Project }>('project/update', {
        projectId: project.id,
        ...settingsParams(project),
      });
      return projectItem(result.project);
    },
    async deleteProject(projectId: string) {
      await client.rpc('project/delete', { projectId });
    },
  };
}

export type ProjectsApi = ReturnType<typeof createProjectsApi>;
