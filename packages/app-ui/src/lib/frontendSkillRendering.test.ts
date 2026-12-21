// @vitest-environment jsdom
import { agentUiHostContext, MarkdownContent, MarkdownStreamPresenter, parseVisualizeMarker, type MarkdownBlock } from '@ririv/agent-ui';
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import english from '../../public/frontend-skills/chat-rendering/SKILL.md?raw';
import chinese from '../../public/frontend-skills/chat-rendering/SKILL.zh-CN.md?raw';
import { parseSkillDocument } from './skillDocument';

function parseMarkdown(content: string): MarkdownBlock[] {
  let blocks: MarkdownBlock[] = [];
  new MarkdownStreamPresenter((output) => { blocks = output.blocks; })
    .update({ itemKey: 'skill-example', content, streaming: false });
  return blocks;
}

it.each([['英文', english], ['中文', chinese]])('%s说明中的公式示例能在聊天正文渲染', async (_, documentSource) => {
  const examples = parseMarkdown(parseSkillDocument(documentSource).body).map((block) => block.node);
  const math = examples.find((node) => node.type === 'code' && node.lang === 'markdown');
  if (math?.type !== 'code') throw new Error('技能未提供 Markdown 公式示例');

  const target = document.createElement('div');
  const view = mount(MarkdownContent, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: { blocks: parseMarkdown(math.value) },
  });
  try {
    flushSync();
    expect(target.querySelector('p .katex')).not.toBeNull();
    expect(target.querySelector('.katex-display .katex')).not.toBeNull();
    expect(target.querySelector('.katex-error')).toBeNull();
  } finally {
    await unmount(view);
  }
});

it.each([['英文', english], ['中文', chinese]])('%s说明中的预览示例保留普通和宽版两种渲染模式', async (_, documentSource) => {
  const examples = parseMarkdown(parseSkillDocument(documentSource).body).map((block) => block.node);
  const previews = examples.flatMap((node) => node.type === 'code' && node.lang === 'text' ? [node.value] : []);
  expect(previews.map(parseVisualizeMarker)).toMatchObject([
    { type: 'file', path: '/absolute/path/card.html', mode: 'normal' },
    { type: 'file', path: '/absolute/path/card.html', mode: 'wide' },
  ]);

  const target = document.createElement('div');
  const readInteractivePreview = vi.fn(async () => '<button>Preview content</button>');
  const view = mount(MarkdownContent, {
    target,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn(), readInteractivePreview }),
    props: { blocks: parseMarkdown(previews.join('\n\n')) },
  });
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(target.querySelector('[data-interactive-preview-mode="normal"] iframe')).not.toBeNull();
      expect(target.querySelector('[data-interactive-preview-mode="wide"] iframe')).not.toBeNull();
    });
    expect(readInteractivePreview).toHaveBeenCalledTimes(2);
  } finally {
    await unmount(view);
  }
});
