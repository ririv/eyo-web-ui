import { describe, expect, it } from 'vitest';
import { groupWebNotices } from './web';

describe('Web 许可证整理', () => {
  it('完全一致的许可共用正文，版权行不同的分别保留', () => {
    expect(groupWebNotices([
      ['a@1', ['相同文本\n许可\n', 'Copyright A\n许可']],
      ['b@1', ['相同文本\r\n许可', 'Copyright B\n许可']],
    ])).toEqual(expect.arrayContaining([
      { names: ['a@1', 'b@1'], text: '相同文本\n许可' },
      { names: ['a@1'], text: 'Copyright A\n许可' },
      { names: ['b@1'], text: 'Copyright B\n许可' },
    ]));
  });
});
