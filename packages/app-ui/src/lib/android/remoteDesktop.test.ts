import { expect, it, vi } from 'vitest';
import { BuildFeature } from '../buildFeatures';
import { isRemoteDesktopAvailable, REMOTE_DESKTOP_CAPABILITY } from './remoteDesktop';

it('未选入 VNC 的 Web 构建不检查宿主远程桌面能力', async () => {
  const rpc = vi.fn();
  await expect(isRemoteDesktopAvailable({ rpc }, [])).resolves.toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});

it.each([true, false])('选入 VNC 后入口跟随宿主能力：%s', async (enabled) => {
  const rpc = vi.fn().mockResolvedValue({ enabled });
  await expect(isRemoteDesktopAvailable({ rpc }, [BuildFeature.Vnc])).resolves.toBe(enabled);
  expect(rpc).toHaveBeenCalledExactlyOnceWith(REMOTE_DESKTOP_CAPABILITY);
});
