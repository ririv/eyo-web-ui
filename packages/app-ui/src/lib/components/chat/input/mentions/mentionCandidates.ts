import type { AppServerFuzzyFileSearchResult } from '@ririv/codex-api';
import type { SkillDisplayInfo } from '$lib/skills';

export type MentionHighlightSource = 'keyboard' | 'pointer';

export type SkillMentionOption = SkillDisplayInfo;

export type FileMentionOption = {
  root: string;
  path: string;
  displayName: string;
  matchType: AppServerFuzzyFileSearchResult['match_type'];
};

export function formatFileMentionLabel(path: string) {
  if (!/\s/.test(path)) return path;
  const escapedPath = path.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  return `"${escapedPath}"`;
}
