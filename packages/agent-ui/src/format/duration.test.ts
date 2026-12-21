import { describe, expect, it } from 'vitest';
import { formatCompactDuration } from './duration.js';

describe('formatCompactDuration', () => {
  it('秒级取整', () => {
    expect(formatCompactDuration(1000)).toBe('1s');
    expect(formatCompactDuration(59_400)).toBe('59s');
  });

  it('小于 10 秒可保留一位小数', () => {
    expect(formatCompactDuration(3_240, { fractionBelowTenSeconds: true })).toBe('3.2s');
    expect(formatCompactDuration(12_400, { fractionBelowTenSeconds: true })).toBe('12s');
  });

  it('分钟与小时只保留两级单位', () => {
    expect(formatCompactDuration(59_600)).toBe('1m');
    expect(formatCompactDuration(125_000)).toBe('2m 5s');
    expect(formatCompactDuration(3_600_000)).toBe('1h');
    expect(formatCompactDuration(3_845_000)).toBe('1h 4m');
  });

  it('非法值返回 null', () => {
    expect(formatCompactDuration(-1)).toBeNull();
    expect(formatCompactDuration(Number.NaN)).toBeNull();
  });
});
