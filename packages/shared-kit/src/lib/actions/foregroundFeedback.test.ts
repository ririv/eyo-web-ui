// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { foregroundFeedback } from './foregroundFeedback';
import { foregroundHover } from './foregroundHover';
import { foregroundPress } from './foregroundPress';

describe('前景悬浮与按压组合', () => {
  it('仅启用悬浮时不安装按压监听，且销毁时移除自己的标记', () => {
    const node = document.createElement('button');
    const listen = vi.spyOn(node, 'addEventListener');
    const hover = foregroundHover(node);
    expect(node.dataset.foregroundHover).toBe('neutral');
    expect(listen).not.toHaveBeenCalled();
    hover.update('accent');
    expect(node.dataset.foregroundHover).toBe('accent');
    hover.destroy();
    expect(node.dataset.foregroundHover).toBeUndefined();
  });

  it('分别挂载时可独立设置色调和销毁', () => {
    const node = document.createElement('button');
    const hover = foregroundHover(node, 'accent');
    const press = foregroundPress(node, 'danger');
    expect(node.dataset.foregroundHover).toBe('accent');
    expect(node.dataset.foregroundPress).toBe('danger');
    press.destroy();
    expect(node.dataset.foregroundPress).toBeUndefined();
    expect(node.dataset.foregroundHover).toBe('accent');
    hover.destroy();
  });

  it('组合挂载时一起更新色调，销毁时同时清理反馈与监听', () => {
    const node = document.createElement('button');
    const feedback = foregroundFeedback(node, 'accent');
    expect([node.dataset.foregroundHover, node.dataset.foregroundPress]).toEqual(['accent', 'accent']);
    feedback.update('danger');
    expect([node.dataset.foregroundHover, node.dataset.foregroundPress]).toEqual(['danger', 'danger']);

    const press = () => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    press();
    expect(node.dataset.foregroundPressed).toBe('');
    feedback.destroy();
    press();
    expect(node.dataset.foregroundHover).toBeUndefined();
    expect(node.dataset.foregroundPress).toBeUndefined();
    expect(node.dataset.foregroundPressed).toBeUndefined();
  });
});
