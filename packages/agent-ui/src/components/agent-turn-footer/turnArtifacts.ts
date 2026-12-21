import { ChatRenderItemType, type ChatRenderItem, type FileChange } from '../../model/index.js';

export type TurnArtifact = Pick<FileChange['changes'][number], 'path' | 'kind'>;

/** 收集一轮 Agent 执行中每个已修改文件的最终状态。 */
export function collectTurnArtifacts(items: ChatRenderItem[]): TurnArtifact[] {
  const artifactsByPath = new Map<string, TurnArtifact>();

  for (const item of items) {
    if (item.type !== ChatRenderItemType.FileChange) continue;

    for (const change of item.data.changes) {
      artifactsByPath.set(change.path, {
        path: change.path,
        kind: change.kind,
      });
    }
  }

  return [...artifactsByPath.values()];
}
