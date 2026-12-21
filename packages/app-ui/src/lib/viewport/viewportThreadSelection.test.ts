import { expect, it, vi } from 'vitest';
import { createViewportThreadSelection } from './viewportThreadSelection';

it('只同步实际选择变化，宿主恢复可用时重新同步当前会话', () => {
  const publish = vi.fn();
  const update = createViewportThreadSelection(publish);
  update({ type: 'inactive' });
  update({ type: 'selected', threadId: 'a' });
  update({ type: 'selected', threadId: 'a' });
  update({ type: 'selected', threadId: 'b' });
  update({ type: 'inactive' });
  update({ type: 'selected', threadId: 'b' });
  update({ type: 'selected', threadId: null });
  update({ type: 'selected', threadId: null });
  expect(publish.mock.calls).toEqual([['a'], ['b'], ['b'], [null]]);
});
