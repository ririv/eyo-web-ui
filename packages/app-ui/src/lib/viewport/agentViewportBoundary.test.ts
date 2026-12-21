import { expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const lib = fileURLToPath(new URL('../', import.meta.url));
function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.(ts|svelte|css)$/.test(file) && !file.includes('.test.') ? [file] : [];
  });
}
it('正式副屏、会话与几何模块不静态依赖 Web 展示或 Mock 场景', () => {
  const formal = [
    join(lib, '../App.svelte'),
    ...sources(join(lib, 'app')),
    ...sources(join(lib, 'components/agent-viewport')),
    ...sources(join(lib, 'components/chat')),
    ...sources(join(lib, 'viewport')),
  ];
  for (const file of formal) {
    const content = readFileSync(file, 'utf8');
    const imports = [...content.matchAll(/\bimport\s+(?!\()[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g)];
    expect(
      imports
        .map((match) => match[1])
        .filter(
          (path) => path.includes('debug/agent-viewport') || path.includes('agent-viewport-web'),
        ),
      file,
    ).toEqual([]);
  }
});

it('Web 展示模块不依赖 Mock 场景或原生编辑器', () => {
  for (const file of sources(join(lib, 'components/agent-viewport-web'))) {
    const content = readFileSync(file, 'utf8');
    const imports = [...content.matchAll(/\bimport\s+(?!\()[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g)];
    expect(
      imports
        .map((match) => match[1])
        .filter((path) =>
          /(?:components\/debug\/|bridge\/mock|agentViewportMock|nativeEditor|NativeComposerEditor)/.test(
            path,
          ),
        ),
      file,
    ).toEqual([]);
  }
});
it('原生连接器不再选择或包含 Web 输入表面', () => {
  const native = readFileSync(
    join(lib, 'components/agent-viewport/NativeAgentViewportComposer.svelte'),
    'utf8',
  );
  expect(native).toContain('NativeComposerEditor');
  expect(native).not.toContain('<textarea');
  expect(native).not.toContain('nativeEditorHost');
  expect(
    readFileSync(join(lib, 'components/agent-viewport/NativeAgentViewport.svelte'), 'utf8'),
  ).not.toMatch(/import AgentViewportComposer\b/);
});

it('原生透明视口保留根样式，主聊天不再参与副屏形变', () => {
  const styles = readFileSync(join(lib, 'viewport/agentViewportTransitions.css'), 'utf8');
  expect(styles).toContain('html.agent-viewport-overlay');
  expect(styles).not.toContain('agent-chat-window');
  expect(readFileSync(join(lib, '../App.svelte'), 'utf8')).toContain(
    "import './lib/viewport/agentViewportTransitions.css'",
  );
  expect(
    readFileSync(join(lib, 'components/agent-viewport-web/AgentViewportOverlay.svelte'), 'utf8'),
  ).not.toContain('html.agent-viewport-overlay');
});
