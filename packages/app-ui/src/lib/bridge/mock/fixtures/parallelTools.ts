import type { AppServerThreadItem } from '@ririv/codex-api';
import { randomId } from '@ririv/shared-kit';

type ToolItem = Extract<AppServerThreadItem, {
  type: 'fileChange' | 'mcpToolCall' | 'webSearch';
}>;

function startTool(item: ToolItem): ToolItem {
  switch (item.type) {
    case 'fileChange':
      return { ...item, status: 'inProgress' };
    case 'mcpToolCall':
      return { ...item, status: 'inProgress', result: null, durationMs: null };
    case 'webSearch':
      return { ...item, results: null };
  }
}

export function createParallelMockTools() {
  const query = 'Svelte transition examples';
  const completed: ToolItem[] = [
    {
      id: randomId(), type: 'mcpToolCall', server: 'filesystem', tool: 'read_file',
      arguments: { path: '/workspace/README.md' }, status: 'completed', environmentId: null,
      appContext: null, mcpAppUi: null, pluginId: null, readOnlyHint: true, error: null, durationMs: 650,
      result: {
        content: [{ type: 'text', text: '# UI demo\nRun npm test to verify changes.' }],
        structuredContent: null, _meta: null,
      },
    },
    {
      id: randomId(), type: 'webSearch', query, action: { type: 'search', query, queries: null },
      results: [{ type: 'text_result', title: 'Svelte transitions', url: 'https://example.invalid/transitions' }],
    },
    {
      id: randomId(), type: 'fileChange', status: 'completed',
      changes: [{
        path: '/workspace/src/App.svelte', kind: { type: 'update', move_path: null },
        diff: '@@ -1 +1 @@\n-<main />\n+<main aria-label="Demo" />',
      }],
    },
  ];
  return { started: completed.map(startTool), completed };
}
