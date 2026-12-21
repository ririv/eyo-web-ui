import { describe, expect, it } from 'vitest';
import { formatFileMentionLabel } from './mentionCandidates';

describe('formatFileMentionLabel', () => {
  it('不改写没有空白的路径', () => {
    expect(formatFileMentionLabel('src/main.ts')).toBe('src/main.ts');
  });

  it('为包含空白的路径加引号并转义特殊字符', () => {
    expect(formatFileMentionLabel('docs/a "quoted" file.md')).toBe('"docs/a \\"quoted\\" file.md"');
    expect(formatFileMentionLabel('dir name\\file.md')).toBe('"dir name\\\\file.md"');
  });
});
