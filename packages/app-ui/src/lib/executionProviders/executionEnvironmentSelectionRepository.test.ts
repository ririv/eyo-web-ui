import { describe, expect, it } from 'vitest';
import {
  createExecutionEnvironmentSelectionRepository,
  type ExecutionEnvironmentSelectionsSnapshot,
} from './executionEnvironmentSelectionRepository';

const STORAGE_KEY = 'infinity.threadExecutionTargets';

const snapshot: ExecutionEnvironmentSelectionsSnapshot = {
  nextThread: null,
  threads: {
    'thread-1': {
      type: 'pending',
      selection: {
        environmentId: 'local:termux',
        displayName: 'Termux',
        reconnect: { type: 'platformProvider', providerId: 'local:termux' },
      },
    },
  },
};

describe('执行环境选择持久存储', () => {
  it('重新创建仓库后恢复会话选择', () => {
    const storage = new MemoryStorage();
    createExecutionEnvironmentSelectionRepository(storage).write(snapshot);

    expect(createExecutionEnvironmentSelectionRepository(storage).read()).toEqual(snapshot);
  });

  it('读取旧 Termux 选择时转换 ID，并丢弃连接期字段', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        nextThread: null,
        threads: {
          'thread-1': {
            type: 'pending',
            selection: {
              environmentId: 'android:termux',
              displayName: 'Termux',
              cwd: '/data/data/com.termux/files/home',
              runtimeWorkspaceRoots: ['/data/data/com.termux/files/home'],
              reconnect: { type: 'platformProvider', providerId: 'android:termux' },
            },
          },
        },
      }),
    );

    // cwd 只在一次连接内有效，读回来会让调用方以为不必重连就能直接用。
    expect(createExecutionEnvironmentSelectionRepository(storage).read()).toEqual(snapshot);
  });

  it('拒绝缺少重连来源的选择', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        nextThread: null,
        threads: {
          'thread-1': {
            type: 'pending',
            selection: { environmentId: 'local:termux', displayName: 'Termux' },
          },
        },
      }),
    );

    expect(() => createExecutionEnvironmentSelectionRepository(storage).read()).toThrow(
      '缺少 reconnect',
    );
  });
});

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length() {
    return this.values.size;
  }
  clear() {
    this.values.clear();
  }
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.values.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}
