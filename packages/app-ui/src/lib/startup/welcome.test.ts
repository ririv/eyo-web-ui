import { expect, it } from 'vitest';
import { WELCOME_STORAGE_KEY } from '../storageKeys';
import { initializeWelcomeState, writeWelcomeState } from './welcome';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

it('首次打开保存模型步骤，未完成退出后继续原来的步骤', () => {
  const storage = memoryStorage();
  expect(initializeWelcomeState(storage, 'noRestoredConversation')).toBe('model');
  expect(storage.getItem(WELCOME_STORAGE_KEY)).toBe('model');
  expect(initializeWelcomeState(storage, 'restoredConversation')).toBe('model');
  writeWelcomeState(storage, 'phone');
  expect(initializeWelcomeState(storage, 'restoredConversation')).toBe('phone');
});

it('已完成引导的安装以后不再显示欢迎页', () => {
  const storage = memoryStorage();
  writeWelcomeState(storage, 'completed');
  expect(initializeWelcomeState(storage, 'noRestoredConversation')).toBe('completed');
});

it('没有引导标记但成功恢复旧会话时，在首屏前迁移为已完成', () => {
  const storage = memoryStorage();
  expect(initializeWelcomeState(storage, 'restoredConversation')).toBe('completed');
  expect(storage.getItem(WELCOME_STORAGE_KEY)).toBe('completed');
  expect(initializeWelcomeState(storage, 'noRestoredConversation')).toBe('completed');
});
