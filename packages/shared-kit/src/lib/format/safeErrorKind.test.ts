import { describe, expect, it } from 'vitest';
import { safeErrorKind } from './safeErrorKind';

describe('安全异常日志类别', () => {
  it('不暴露异常正文、名称或堆栈', () => {
    const error = new Error('private-token');
    error.name = 'private-name';
    error.stack = 'private-stack';

    expect(safeErrorKind(error)).toBe('exception');
    expect(safeErrorKind('private-token')).toBe('string');
  });
});
