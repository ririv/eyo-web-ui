import type { WebSearchCallDetails } from '@ririv/agent-ui';

export const MOCK_DEEPSEEK_SEARCH_CALL_ID = 'web-deepseek-vite';
export const MOCK_DEEPSEEK_SEARCH_QUERY = 'site:vite.dev getting started Vite';

export function mockWebSearchCall(callId: string): WebSearchCallDetails | null {
  if (callId !== MOCK_DEEPSEEK_SEARCH_CALL_ID) return null;
  return {
    arguments: JSON.stringify({ search_query: [{ q: MOCK_DEEPSEEK_SEARCH_QUERY }] }),
    output: [{
      type: 'input_text',
      text: JSON.stringify([{
        query: MOCK_DEEPSEEK_SEARCH_QUERY,
        results: [
          { title: 'Getting Started', url: 'https://vite.dev/guide/', snippet: 'Scaffolding your first Vite project.' },
          { title: '开始', url: 'https://cn.vite.dev/guide/', snippet: '搭建第一个 Vite 项目。' },
        ],
      }]),
    }],
    failed: false,
  };
}
