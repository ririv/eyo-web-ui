import { describe, expect, it } from 'vitest';
import { localDeviceKind } from './localDeviceKind';

const touch = (width: number, height: number) => ({ width, height, coarsePointer: true });

describe('localDeviceKind', () => {
  it('桌面系统显示电脑', () => {
    expect(localDeviceKind('macos', touch(1024, 1366))).toBe('computer');
    expect(localDeviceKind('linux', touch(1920, 1080))).toBe('computer');
  });

  it('移动系统按最短边 600 区分手机和平板，横竖屏结果一致', () => {
    expect(localDeviceKind('ios', touch(440, 956))).toBe('phone');
    expect(localDeviceKind('ios', touch(1133, 744))).toBe('tablet');
    expect(localDeviceKind('android', touch(412, 915))).toBe('phone');
    expect(localDeviceKind('android', touch(800, 1280))).toBe('tablet');
  });

  it('非触摸的界面不推断为平板，避免桌面浏览器连接移动端时误判', () => {
    expect(localDeviceKind('android', { width: 1920, height: 1080, coarsePointer: false })).toBe('phone');
  });
});
