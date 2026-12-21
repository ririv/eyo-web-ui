import { expect, it, vi } from 'vitest';
import { createSiteIconLoader } from './siteIcon';

it('同一个站点共享在途请求和已完成的图标', async () => {
  const icon = { status: 'available', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' } as const;
  const request = vi.fn().mockResolvedValue(icon);
  const load = createSiteIconLoader(request);
  const first = load('https://docs.python.org');

  expect(load('https://docs.python.org')).toBe(first);
  await expect(first).resolves.toBe(icon);
  expect(load('https://docs.python.org')).toBe(first);
  await load('https://developer.android.com');
  expect(request.mock.calls).toEqual([
    ['https://docs.python.org'],
    ['https://developer.android.com'],
  ]);
});

it('没有图标时不请求任何替代地址，也不重复发起请求', async () => {
  const request = vi.fn().mockRejectedValue(new Error('站点未提供图标'));
  const load = createSiteIconLoader(request);
  await expect(load('https://example.com')).resolves.toEqual({ status: 'unavailable' });
  await expect(load('https://example.com')).resolves.toEqual({ status: 'unavailable' });
  expect(request).toHaveBeenCalledExactlyOnceWith('https://example.com');
});
