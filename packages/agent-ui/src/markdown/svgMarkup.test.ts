// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mergeSvgFrame, parseSvgMarkup } from './svgMarkup.js';

describe('parseSvgMarkup', () => {
  it('流式片段只渲染完整标签并自动闭合未结束元素', () => {
    const svg = parseSvgMarkup(
      '<svg viewBox="0 0 10 10"><g fill="red"><rect width="4" height="4"/><circle cx="5" c',
      true,
    );
    expect(svg?.getAttribute('viewBox')).toBe('0 0 10 10');
    expect(svg?.querySelector('g > rect')).not.toBeNull();
    expect(svg?.querySelector('circle')).toBeNull();
  });

  it('根标签未完整时不渲染', () => {
    expect(parseSvgMarkup('<svg viewBox="0 0', true)).toBeNull();
    expect(parseSvgMarkup('not svg', false)).toBeNull();
  });

  it('移除脚本、事件、外部引用和非 SVG 内容', () => {
    const svg = parseSvgMarkup(
      [
        '<svg onload="alert(1)">',
        '<script>alert(1)</script>',
        '<foreignObject><div>html</div></foreignObject>',
        '<a href="https://example.com"><rect/></a>',
        '<use href="https://example.com/x.svg#a"/>',
        '<use href="#local"/>',
        '<rect fill="url(https://example.com/p)" stroke="url(#grad)"/>',
        '<style>@import url(https://example.com/x.css);</style>',
        '<animate attributeName="href" to="javascript:alert(1)"/>',
        '</svg>',
      ].join(''),
      false,
    )!;
    expect(svg.hasAttribute('onload')).toBe(false);
    expect(svg.querySelector('script, foreignObject, a, style')).toBeNull();
    const uses = svg.querySelectorAll('use');
    expect([...uses].map((use) => use.getAttribute('href'))).toEqual([null, '#local']);
    const rect = svg.querySelector('rect')!;
    expect(rect.hasAttribute('fill')).toBe(false);
    expect(rect.getAttribute('stroke')).toBe('url(#grad)');
    const animate = svg.querySelector('animate')!;
    expect(animate.hasAttribute('attributeName')).toBe(false);
    expect(animate.hasAttribute('to')).toBe(false);
  });
});

describe('mergeSvgFrame', () => {
  it('流式新帧保留已画出的节点，只返回新出现的可见图元', () => {
    const source =
      '<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>' +
      '<g><rect width="4"/></g><circle r="2"/><text>hi</text></svg>';
    const current = parseSvgMarkup(source.slice(0, source.indexOf('<circle')), true)!;
    const rect = current.querySelector('rect');

    const inserted = mergeSvgFrame(current, parseSvgMarkup(source, false)!);

    expect(current.querySelector('rect')).toBe(rect);
    expect(inserted.map((element) => element.localName)).toEqual(['circle', 'text']);
    expect(current.querySelector('text')?.textContent).toBe('hi');
  });
});
