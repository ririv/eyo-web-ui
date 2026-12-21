import { describe, expect, it } from 'vitest';
import { sharedMessageStore } from './sharedMessageStore.svelte';

describe('sharedMessageStore', () => {
  it('同一毫秒内连续添加的通知拥有不同 id', () => {
    const ids = [
      sharedMessageStore.success('a'),
      sharedMessageStore.error('b'),
      sharedMessageStore.info('c'),
    ];
    expect(new Set(ids).size).toBe(3);
    ids.forEach((id) => sharedMessageStore.remove(id));
    expect(sharedMessageStore.list).toHaveLength(0);
  });
});
