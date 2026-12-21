import { expect, it } from 'vitest';
import { mockWelcomeUrl, readMockWelcomeRoute } from './mockWelcomeRoute';

it('只在 Mock 地址恢复欢迎页，并能恢复展开的手机操控方式', () => {
  expect(readMockWelcomeRoute('?welcome=phone-methods')).toBeNull();
  expect(readMockWelcomeRoute('?mock')).toBeNull();
  expect(readMockWelcomeRoute('?mock&welcome=model')).toBe('model');
  expect(readMockWelcomeRoute('?mock&welcome=phone')).toBe('phone');
  expect(readMockWelcomeRoute('?mock&welcome=phone-methods')).toBe('phone-methods');
});

it('更新或清除欢迎页地址不改变原页面与其他 Mock 参数', () => {
  const open = mockWelcomeUrl('http://localhost:5173/?mock&lang=zh#/settings/appearance', 'phone-methods');
  expect(readMockWelcomeRoute(open.search)).toBe('phone-methods');
  expect(open.hash).toBe('#/settings/appearance');
  expect(open.searchParams.get('lang')).toBe('zh');
  const closed = mockWelcomeUrl(open.href, null);
  expect(readMockWelcomeRoute(closed.search)).toBeNull();
  expect(closed.searchParams.has('mock')).toBe(true);
  expect(closed.searchParams.get('lang')).toBe('zh');
  expect(closed.hash).toBe(open.hash);
});
