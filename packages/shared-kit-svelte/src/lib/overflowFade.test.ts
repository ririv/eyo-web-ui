// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { overflowFade, overflowMaskImage, OverflowHint } from './overflowFade.js';

describe('overflowMaskImage', () => {
  it('为需要渐隐的边缘生成内容蒙版', () => {
    expect(overflowMaskImage(OverflowHint.End)).toBe(
      'linear-gradient(to right, black 0, black calc(100% - 26px), rgb(0 0 0 / 84%) calc(100% - 19.5px), rgb(0 0 0 / 50%) calc(100% - 13px), rgb(0 0 0 / 16%) calc(100% - 6.5px), transparent 100%)',
    );
    expect(overflowMaskImage(OverflowHint.Both)).toBe(
      'linear-gradient(to right, transparent 0, rgb(0 0 0 / 16%) 6.5px, rgb(0 0 0 / 50%) 13px, rgb(0 0 0 / 84%) 19.5px, black 26px, black calc(100% - 26px), rgb(0 0 0 / 84%) calc(100% - 19.5px), rgb(0 0 0 / 50%) calc(100% - 13px), rgb(0 0 0 / 16%) calc(100% - 6.5px), transparent 100%)',
    );
    expect(overflowMaskImage(OverflowHint.None)).toBe('none');
  });
});

describe('overflowFade', () => {
  it('纵向只淡出仍有内容被截住的那一侧', () => {
    const element = document.createElement('div');
    Object.defineProperty(element, 'clientHeight', { get: () => 200 });
    Object.defineProperty(element, 'scrollHeight', { get: () => 500 });
    // jsdom 不认 mask-image，换成普通对象记录写入值。
    const style = {
      maskImage: '',
      setProperty() {},
      removeProperty(name: string) {
        if (name === 'mask-image') style.maskImage = '';
        return '';
      },
    };
    Object.defineProperty(element, 'style', { value: style });
    const action = overflowFade(element, { axis: 'y' });

    expect(element.style.maskImage).toBe(overflowMaskImage(OverflowHint.End, 'y'));
    expect(element.style.maskImage).toContain('to bottom');

    element.scrollTop = 100;
    element.dispatchEvent(new Event('scroll'));
    expect(element.style.maskImage).toBe(overflowMaskImage(OverflowHint.Both, 'y'));

    element.scrollTop = 300;
    element.dispatchEvent(new Event('scroll'));
    expect(element.style.maskImage).toBe(overflowMaskImage(OverflowHint.Start, 'y'));

    action.destroy();
    expect(element.style.maskImage).toBe('');
  });
});
