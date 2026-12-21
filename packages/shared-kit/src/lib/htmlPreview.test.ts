// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  buildHtmlPreviewDocument,
  buildHtmlPreviewEnvelope,
  HTML_PREVIEW_CSP,
} from './htmlPreview';
import { createVisualizeRuntime } from './visualizeRuntime';

describe('隔离 HTML 文档', () => {
  it('完整文档和片段均在用户脚本前安装策略，移除外部 base 和刷新', () => {
    for (const source of [
      '<button>hello</button><script>window.ran=true</script>',
      '<html><head><base href="https://example.com"><meta http-equiv="refresh" content="0;url=https://example.com"><script>window.ran=true</script></head><body>hello</body></html>',
    ]) {
      const doc = new DOMParser().parseFromString(buildHtmlPreviewDocument(source), 'text/html');
      expect(doc.head.firstElementChild?.getAttribute('content')).toBe(HTML_PREVIEW_CSP);
      expect(doc.querySelector('base')).toBeNull();
      expect(doc.querySelector('meta[http-equiv="refresh"]')).toBeNull();
      expect(doc.querySelectorAll('script')).toHaveLength(2);
      expect(doc.body.textContent).toContain('hello');
    }
  });
  it('外层只允许隔离子页面，保留原始脚本与不可信闭合标签', () => {
    const content = '<p>&lt;/iframe&gt;</p><script>window.example="<iframe>"</script>';
    const doc = new DOMParser().parseFromString(buildHtmlPreviewEnvelope(content), 'text/html');
    const frame = doc.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.srcdoc).toContain('window.example="<iframe>"');
    expect(doc.querySelectorAll('iframe')).toHaveLength(1);
    expect(doc.querySelector('meta')?.content).toContain('frame-src about:');
  });
  it('兼容运行时语法有效且不把状态保存到宿主', () => {
    const runtime = createVisualizeRuntime();
    expect(() => new Function('report', runtime.script)).not.toThrow();
    expect(runtime.script).not.toContain('localStorage');
    expect(runtime.css).toContain('--font-size-base');
  });
  it('高度包含折叠外边距，不受滚动偏移或旧视口影响，并支持收缩', () => {
    const doc = new DOMParser().parseFromString(
      buildHtmlPreviewDocument('<p>content</p>'),
      'text/html',
    );
    let rootHeight = 230;
    doc.documentElement.getBoundingClientRect = () => ({ height: rootHeight }) as DOMRect;
    doc.body.getBoundingClientRect = () => ({ top: -65, height: 180 }) as DOMRect;
    Object.defineProperty(doc.body, 'scrollHeight', { value: 180 });
    Object.defineProperty(doc.documentElement, 'scrollHeight', { value: 500 });
    Object.defineProperty(doc, 'fonts', { value: { ready: Promise.resolve() } });
    const postMessage = vi.fn();
    const frames: FrameRequestCallback[] = [];
    let resize = () => {};
    class TestResizeObserver {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
    }
    class TestMutationObserver {
      observe() {}
    }
    const run = new Function(
      'window',
      'document',
      'parent',
      'ResizeObserver',
      'MutationObserver',
      'getComputedStyle',
      'requestAnimationFrame',
      doc.querySelector('script')!.textContent!,
    );
    run(
      { scrollY: 90, addEventListener() {} },
      doc,
      { postMessage },
      TestResizeObserver,
      TestMutationObserver,
      () => ({ marginBottom: '15px' }),
      (callback: FrameRequestCallback) => frames.push(callback),
    );
    doc.dispatchEvent(new Event('DOMContentLoaded'));
    frames.shift()!(0);
    expect(postMessage).toHaveBeenLastCalledWith(
      { type: 'html-preview:resize', height: 230 },
      '*',
    );
    rootHeight = 400;
    resize();
    frames.shift()!(0);
    expect(postMessage).toHaveBeenLastCalledWith(
      { type: 'html-preview:resize', height: 400 },
      '*',
    );
    rootHeight = 230;
    resize();
    frames.shift()!(0);
    expect(postMessage).toHaveBeenLastCalledWith(
      { type: 'html-preview:resize', height: 230 },
      '*',
    );
  });
});
