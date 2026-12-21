import { describe, expect, it } from 'vitest';
import { pageStackDirection } from './pageStack';

describe('页面栈', () => {
  it('从层级判断前进和返回，支持跨层进入', () => {
    const list = { key: 'mcp-list', depth: 0, branch: 'mcp' };
    const service = { key: 'mcp-server', depth: 1, branch: 'mcp' };
    const edit = { key: 'mcp-edit', depth: 2, branch: 'mcp' };
    expect(pageStackDirection(list, edit)).toBe('forward');
    expect(pageStackDirection(edit, service)).toBe('backward');
    expect(pageStackDirection(service, list)).toBe('backward');
  });

  it('同层替换和跨分组切换不播放方向性转场', () => {
    const service = { key: 'mcp-server', depth: 1, branch: 'mcp' };
    expect(pageStackDirection(service, { ...service, key: 'other-server' })).toBe('none');
    expect(pageStackDirection(service, { key: 'skills-list', depth: 0, branch: 'skills' })).toBe('none');
  });

  it('保留主步骤实例，同时让供应商详情到手机步骤向前推入', () => {
    const model = { key: 'main', depth: 0 };
    const provider = { key: 'provider-deepseek', depth: 1 };
    const phone = { key: 'main', depth: 2 };
    expect(pageStackDirection(model, phone)).toBe('none');
    expect(pageStackDirection(provider, phone)).toBe('forward');
    expect(pageStackDirection(provider, model)).toBe('backward');
  });
});
