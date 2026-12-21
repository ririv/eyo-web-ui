import { describe, expect, it } from 'vitest';
import {
  codeLanguageHintFromFileName,
  highlightCode,
  subscribeCodeHighlightLanguages,
} from './codeHighlight';

function waitForHighlighted(code: string, language: string) {
  return new Promise<void>((resolve) => {
    const unsubscribe = subscribeCodeHighlightLanguages(() => {
      if (highlightCode(code, language).type !== 'highlighted') return;
      unsubscribe();
      resolve();
    });
  });
}

describe('highlightCode', () => {
  it('使用已注册语言输出高亮 HTML', () => {
    const result = highlightCode('const answer: number = 42;', 'ts');
    expect(result.type).toBe('highlighted');
    if (result.type === 'highlighted') {
      expect(result.language).toBe('typescript');
      expect(result.html).toContain('hljs-');
    }
  });

  it('未知语言和缺少语言时保持原始纯文本', () => {
    expect(highlightCode('<script>alert(1)</script>', 'unknown-language')).toEqual({
      type: 'plain',
      code: '<script>alert(1)</script>',
    });
    expect(highlightCode('plain text')).toEqual({ type: 'plain', code: 'plain text' });
  });

  it('语言按需加载完成后由纯文本切换为高亮', async () => {
    expect(highlightCode('fn main() {}', 'rs').type).toBe('plain');
    await waitForHighlighted('fn main() {}', 'rs');
    expect(highlightCode('fn main() {}', 'rust').type).toBe('highlighted');
  });

  it('支持 Markdown diff 代码块', async () => {
    const code = '-old\n+new';
    expect(highlightCode(code, 'diff').type).toBe('plain');
    await waitForHighlighted(code, 'diff');
    const result = highlightCode(code, 'patch');
    expect(result.type).toBe('highlighted');
    if (result.type === 'highlighted') expect(result.html).toContain('hljs-addition');
  });

  it('从扩展名和特殊文件名提取语言提示', () => {
    expect(codeLanguageHintFromFileName('/workspace/src/main.rs')).toBe('rs');
    expect(codeLanguageHintFromFileName('/workspace/Dockerfile')).toBe('dockerfile');
    expect(codeLanguageHintFromFileName('CMakeLists.txt')).toBe('cmake');
  });
});
