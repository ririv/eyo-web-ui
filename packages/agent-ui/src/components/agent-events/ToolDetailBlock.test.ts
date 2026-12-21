// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import ToolDetailBlock from './ToolDetailBlock.svelte';

let component: ReturnType<typeof mount>;
let host: HTMLElement;
afterEach(async () => {
  await unmount(component);
  host.remove();
});

function render(content: string) {
  host = document.createElement('div');
  component = mount(ToolDetailBlock, { target: host, props: { label: '参数', content } });
  flushSync();
}

describe('工具详情渲染', () => {
  it('JSON 有缩进和语法颜色，不改变详情表面', () => {
    render('{"query":"Fibonacci"}');
    expect(host.querySelector('pre')?.textContent).toBe('{\n  "query": "Fibonacci"\n}');
    expect(host.querySelector('code.hljs .hljs-attr')).not.toBeNull();
  });
  it('普通结果是纯文本，不解释 HTML', () => {
    render('<img src=x onerror=alert(1)>');
    expect(host.querySelector('pre')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('code')).toBeNull();
  });
});
