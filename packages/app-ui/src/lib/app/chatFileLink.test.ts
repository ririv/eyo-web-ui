import { describe, expect, it } from 'vitest';
import { chatFileTarget, parseChatFileLink } from './chatFileLink';

describe('聊天里的文件链接', () => {
  it.each(['https://example.test/report.pdf', 'mailto:test@example.test', '//example.test/file', '#heading', 'eyo://conversation/1'])(
    '不拦截普通链接 %s',
    (href) => expect(parseChatFileLink(href)).toEqual({ type: 'external' }),
  );

  it.each(['./docs/report%20Q1.pdf', '/work/project/docs/report%20Q1.pdf#page=2', 'file:///work/project/docs/report%20Q1.pdf'])(
    '把 %s 解析到会话目录内',
    (href) => {
      const link = parseChatFileLink(href);
      expect(link.type === 'file' ? chatFileTarget('/work/project', link.path) : link).toEqual({
        type: 'resolved', fileName: 'report Q1.pdf',
        target: { type: 'workspaceFile', workspaceId: '/work/project', relativePath: 'docs/report Q1.pdf' },
      });
    },
  );

  it.each(['file://remote/work/project/report.pdf', './bad%ZZ.pdf', './docs%2Freport.pdf'])(
    '拒绝无效文件链接 %s', (href) => expect(parseChatFileLink(href)).toEqual({ type: 'invalid' }),
  );

  it.each([
    ['../report.pdf', '/work/report.pdf'],
    ['/work/project-other/report.pdf', '/work/project-other/report.pdf'],
    ['/work/project/../report.pdf', '/work/report.pdf'],
  ])('目录外路径 %s 只打开单个文件', (link, path) => {
    expect(chatFileTarget('/work/project', link)).toEqual({
      type: 'resolved', fileName: 'report.pdf', target: { type: 'localFile', path },
    });
  });

  it('绝对路径无需会话目录，但相对路径必须有基准目录', () => {
    expect(chatFileTarget(null, '/Downloads/report.pdf')).toMatchObject({
      type: 'resolved', target: { type: 'localFile', path: '/Downloads/report.pdf' },
    });
    expect(chatFileTarget(null, './report.pdf')).toEqual({ type: 'workspace' });
  });

  it.each(['/work/', '../../../report.pdf'])(
    '拒绝无文件名或超出文件系统根目录的路径 %s',
    (path) => expect(chatFileTarget('/work/project', path)).toEqual({ type: 'invalid' }),
  );

  it('支持从同一 Windows 工作目录打开文件', () => {
    const link = parseChatFileLink('file:///C:/Project/docs/preview.md');
    expect(link.type === 'file' ? chatFileTarget('c:\\project', link.path) : link).toEqual({
      type: 'resolved', fileName: 'preview.md',
      target: { type: 'workspaceFile', workspaceId: 'c:\\project', relativePath: 'docs/preview.md' },
    });
  });

  it('允许 Windows 绝对路径指向另一个盘符', () => {
    expect(chatFileTarget('C:\\Project', 'D:/Downloads/report.pdf')).toMatchObject({
      type: 'resolved', target: { type: 'localFile', path: 'D:/Downloads/report.pdf' },
    });
  });
});
