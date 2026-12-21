import { describe, expect, it } from 'vitest';
import { parseSystemPermissions } from './systemPermissions';

const item = (id: string, state = 'granted', grant?: string) => ({ id, state, grant });
const all = ['battery', 'notifications', 'overlay', 'accessibility', 'files'].map((id) => item(id));

describe('parseSystemPermissions', () => {
  it('按固定顺序返回，并保留授权方式', () => {
    const result = parseSystemPermissions({
      permissions: [...all.slice(1), item('battery', 'missing', 'dialog')],
    });
    expect(result.map((permission) => permission.id)).toEqual([
      'files',
      'accessibility',
      'overlay',
      'notifications',
      'battery',
    ]);
    expect(result[4].state).toEqual({ type: 'missing', grant: 'dialog' });
  });

  it('宿主漏报或重复时报错，不静默缺行', () => {
    expect(() => parseSystemPermissions({ permissions: all.slice(1) })).toThrow();
    expect(() =>
      parseSystemPermissions({ permissions: [...all.slice(1), item('files'), item('files')] }),
    ).toThrow();
  });

  it('缺少授权方式的 missing 状态无效', () => {
    expect(() =>
      parseSystemPermissions({ permissions: [...all.slice(1), item('battery', 'missing')] }),
    ).toThrow();
  });
});
