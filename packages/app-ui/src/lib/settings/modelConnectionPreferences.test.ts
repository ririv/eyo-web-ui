import { expect, it } from 'vitest';
import {
  orderModelConnections,
  readModelConnectionPreferences,
  reorderModelConnections,
  setModelConnectionEnabled,
} from './modelConnectionPreferences';

it('只重排当前列表中可见的连接，保留其它连接的位置和启用状态', () => {
  const previous = readModelConnectionPreferences(
    JSON.stringify({
      order: ['openai', 'custom', 'deepseek'],
      disabled: ['deepseek'],
    }),
  );
  const reordered = reorderModelConnections(previous, ['deepseek', 'openai']);
  expect(reordered.order.slice(0, 3)).toEqual(['deepseek', 'custom', 'openai']);
  expect(reordered.disabled).toEqual(['deepseek']);
  const enabled = setModelConnectionEnabled(reordered, 'deepseek', true);
  expect(enabled.disabled).toEqual([]);
  expect(
    orderModelConnections(
      [{ providerId: 'openai' }, { providerId: 'deepseek' }, { providerId: 'custom' }],
      enabled.order,
    ).map(({ providerId }) => providerId),
  ).toEqual(['deepseek', 'custom', 'openai']);
});
