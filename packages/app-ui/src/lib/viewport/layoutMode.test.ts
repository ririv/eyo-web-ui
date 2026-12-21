import { describe, expect, it } from 'vitest';
import { SPLIT_LAYOUT_MEDIA_QUERY, SPLIT_LAYOUT_MIN_WIDTH, layoutModeForWidth } from './layoutMode';

describe('响应式布局断点', () => {
  it('只在断点以下使用栈式布局', () => {
    expect(layoutModeForWidth(SPLIT_LAYOUT_MIN_WIDTH - 1)).toBe('stacked');
    expect(layoutModeForWidth(SPLIT_LAYOUT_MIN_WIDTH)).toBe('split');
    expect(layoutModeForWidth(SPLIT_LAYOUT_MIN_WIDTH + 1)).toBe('split');
    expect(layoutModeForWidth(767.99)).toBe('stacked');
    expect(layoutModeForWidth(768.18)).toBe('split');
  });

  it('媒体查询与布局断点来自同一个定义', () => {
    expect(SPLIT_LAYOUT_MEDIA_QUERY).toBe('(min-width: 768px)');
  });
});
