import { describe, expect, it } from 'vitest';
import { MockPhoneControl } from '$lib/bridge/mock/platform/phoneControl';
import { createPhoneControlApi, parsePhoneControlStatus } from './phoneControl';

function setup(scenario = 'unavailable') {
  const mock = new MockPhoneControl();
  mock.setScenario(scenario);
  return createPhoneControlApi({
    rpc: (async (method: string, params?: Record<string, unknown>) =>
      mock.handle(method.replace('i-platform/phoneControl/', ''), params)) as never,
  });
}

describe('parsePhoneControlStatus', () => {
  const shizuku = { type: 'unavailable' };
  const accessibility = { type: 'permissionRequired' };
  const base = { authorized: false, services: [], accessibility, accessibilityEnabled: false };

  it('拒绝来源与 ADB 状态不一致的宿主响应', () => {
    expect(() =>
      parsePhoneControlStatus({ ...base, privilegedSource: 'adb', adb: { type: 'inactive' }, shizuku }),
    ).toThrow();
    expect(() =>
      parsePhoneControlStatus({
        ...base,
        privilegedSource: 'disabled',
        adb: { type: 'active', connection: { type: 'pairingRequired' } },
        shizuku,
      }),
    ).toThrow();
    expect(
      parsePhoneControlStatus({ ...base, privilegedSource: 'shizuku', adb: { type: 'unsupported' }, shizuku })
        .adb,
    ).toEqual({ type: 'unsupported' });
  });

  it('拒绝未知来源和无效身份', () => {
    expect(() =>
      parsePhoneControlStatus({ ...base, privilegedSource: 'root', adb: { type: 'inactive' }, shizuku }),
    ).toThrow();
    expect(() =>
      parsePhoneControlStatus({
        ...base,
        privilegedSource: 'disabled',
        adb: { type: 'inactive' },
        shizuku: { type: 'connected', source: 'shizuku', identity: 'system' },
      }),
    ).toThrow();
  });

  it('授权与可用方式必须明确给出，可用方式按固定顺序去重', () => {
    const channel = { privilegedSource: 'disabled', adb: { type: 'inactive' }, shizuku, accessibility, accessibilityEnabled: false };
    expect(() => parsePhoneControlStatus({ ...channel, services: [] })).toThrow(
      '缺少手机操控授权状态',
    );
    expect(() => parsePhoneControlStatus({ ...channel, authorized: true })).toThrow(
      '可用操控方式格式无效',
    );
    expect(() =>
      parsePhoneControlStatus({ ...channel, authorized: true, services: ['root'] }),
    ).toThrow('可用操控方式格式无效');
    expect(() =>
      parsePhoneControlStatus({ ...channel, authorized: true, services: ['adb', 'adb'] }),
    ).toThrow('可用操控方式格式无效');
    expect(() =>
      parsePhoneControlStatus({ ...channel, authorized: true, services: ['accessibility'] }),
    ).toThrow('无障碍服务状态与权限来源不一致');
  });
});

describe('Mock 手机控制', () => {
  it('ADB 只接受正确配对码，切走后不再激活', async () => {
    const api = setup();
    await expect(api.pairAdb('123456')).rejects.toThrow();
    expect((await api.selectPrivilegedSource('adb')).adb).toEqual({
      type: 'active',
      connection: { type: 'pairingRequired' },
    });
    await expect(api.pairAdb('000000')).rejects.toThrow();
    expect((await api.pairAdb('123456')).adb).toEqual({
      type: 'active',
      connection: { type: 'connected', port: 37002 },
    });
    expect((await api.selectPrivilegedSource('disabled')).adb).toEqual({ type: 'inactive' });
  });

  it('Shizuku 不自动升级 root，切换来源时断开连接', async () => {
    const api = setup('suiRoot');
    await api.selectPrivilegedSource('shizuku');
    await expect(api.connectShizuku('shell')).rejects.toThrow();
    expect((await api.connectShizuku('root')).shizuku.type).toBe('connected');
    expect((await api.selectPrivilegedSource('adb')).shizuku.type).toBe('disconnected');
  });

  it('无障碍独立授权，连接或关闭 ADB 不影响它', () => {
    let accessibility = false;
    const mock = new MockPhoneControl(() => accessibility);
    expect(mock.handle('status').services).toEqual([]);
    accessibility = true;
    expect(mock.handle('status').services).toEqual([]);
    expect(mock.handle('accessibility/setEnabled', { enabled: true }).services).toEqual(['accessibility']);
    mock.handle('select', { source: 'adb' });
    expect(mock.handle('adb/pair', { code: '123456' }).services).toEqual(['accessibility', 'adb']);
    expect(mock.handle('accessibility/setEnabled', { enabled: false }).services).toEqual(['adb']);
    expect(mock.handle('accessibility/setEnabled', { enabled: true }).services).toEqual(['accessibility', 'adb']);
    expect(mock.handle('select', { source: 'disabled' }).services).toEqual(['accessibility']);
  });

  it('系统不支持 ADB 时不能选择', async () => {
    const api = setup('adbUnsupported');
    await expect(api.selectPrivilegedSource('adb')).rejects.toThrow();
  });
});
