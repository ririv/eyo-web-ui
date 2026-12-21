import { expect, it } from 'vitest';
import { resolveFloatingSurface } from './floatingSurface';

it('没有悬浮呈现时保留主页面', () => {
  expect(resolveFloatingSurface(null, null)).toEqual({ type: 'main' });
});
it('只有常驻助手时使用助手呈现', () => {
  expect(resolveFloatingSurface(null, { requestId: 1 })).toEqual({
    type: 'phone',
    value: { requestId: 1 },
  });
});
it('副屏打开后优先使用副屏，不因常驻助手已有请求而回到主页面', () => {
  const workspace = { threadId: 'browser' };
  expect(resolveFloatingSurface(workspace, { requestId: 1 })).toEqual({
    type: 'workspace',
    value: workspace,
  });
});
it('副屏退出后可重新呈现助手，不改动其保存的选择', () => {
  const phone = { requestId: 1, conversation: { type: 'unselected' } };
  resolveFloatingSurface({ threadId: 'browser' }, phone);
  expect(resolveFloatingSurface(null, phone)).toEqual({ type: 'phone', value: phone });
});
