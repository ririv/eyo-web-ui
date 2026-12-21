import { ExecStatus, type McpToolCall } from '../model/index.js';

type McpResult = Extract<McpToolCall['state'], { type: 'completed' | 'failed' }>['result'];

export interface McpResultDetails {
  content: string | null;
  structuredContent: string | null;
}

export function mcpToolCallStatus(data: McpToolCall): ExecStatus {
  switch (data.state.type) {
    case 'running':
      return ExecStatus.Running;
    case 'completed':
      return ExecStatus.Success;
    case 'failed':
      return ExecStatus.Failed;
  }
}

export function formatMcpJson(value: McpToolCall['arguments']): string {
  return JSON.stringify(value, null, 2);
}

export function mcpResultDetails(result: McpResult): McpResultDetails {
  if (!result) return { content: null, structuredContent: null };

  const content = result.content
    .map((item) => {
      if (
        typeof item === 'object' &&
        item !== null &&
        !Array.isArray(item) &&
        item.type === 'text' &&
        typeof item.text === 'string'
      ) {
        return item.text;
      }
      return JSON.stringify(item, null, 2);
    })
    .filter(Boolean)
    .join('\n\n');

  return {
    content: content || null,
    structuredContent:
      result.structuredContent === null ? null : JSON.stringify(result.structuredContent, null, 2),
  };
}
