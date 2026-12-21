import type { BaseClient } from '$lib/appServer/base-client';
import { BridgeRpcError } from '$lib/appServer/runtime/rpc-error';

/**
 * Android Shell 和 Android 副屏共享同一个特权来源，无障碍独立开启。
 */
export type PhonePrivilegedSource = 'disabled' | 'adb' | 'shizuku';
export type AccessibilityStatus =
  | { type: 'unsupported' }
  | { type: 'permissionRequired' }
  | { type: 'connecting' }
  | { type: 'connected' };

export type AdbConnection =
  | { type: 'disconnected' }
  | { type: 'discovering' }
  | { type: 'waitingForWireless' }
  | { type: 'pairingRequired' }
  | { type: 'connecting'; port: number }
  | { type: 'failed'; message: string }
  | { type: 'connected'; port: number };

export type AdbStatus =
  | { type: 'unsupported' }
  | { type: 'inactive' }
  | { type: 'active'; connection: AdbConnection };

export type PrivilegeIdentity = 'shell' | 'root';
export type ShizukuStatus =
  | { type: 'unavailable' }
  | { type: 'unsupported'; version: number }
  | {
      type: 'permissionRequired' | 'disconnected' | 'connected';
      source: 'shizuku' | 'sui';
      identity: PrivilegeIdentity;
    };

/**
 * 当前可用的操控方式，由宿主根据各自的权限与连接状态判断：
 * 只报告用户选中且已经连通的来源。
 */
export const PHONE_CONTROL_SERVICES = ['accessibility', 'adb', 'shizuku'] as const;
export type PhoneControlService = (typeof PHONE_CONTROL_SERVICES)[number];

export type PhoneControlStatus = {
  /** 用户是否允许 Agent 操控手机；关闭时所有操控工具都不可用，但保留各通道的配置。 */
  authorized: boolean;
  services: PhoneControlService[];
  privilegedSource: PhonePrivilegedSource;
  accessibilityEnabled: boolean;
  adb: AdbStatus;
  shizuku: ShizukuStatus;
  accessibility: AccessibilityStatus;
};

function record(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object') throw new Error(message);
  return value as Record<string, unknown>;
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 65535;
}

function parseConnection(value: unknown): AdbConnection {
  const data = record(value, '本机 ADB 连接状态格式无效');
  switch (data.type) {
    case 'disconnected':
    case 'discovering':
    case 'waitingForWireless':
    case 'pairingRequired':
      return { type: data.type };
    case 'failed':
      if (typeof data.message === 'string') return { type: 'failed', message: data.message };
      break;
    case 'connecting':
    case 'connected':
      if (isPort(data.port)) return { type: data.type, port: data.port };
  }
  throw new Error('本机 ADB 连接状态格式无效');
}

function parseAdb(value: unknown): AdbStatus {
  const data = record(value, '本机 ADB 状态格式无效');
  switch (data.type) {
    case 'unsupported':
    case 'inactive':
      return { type: data.type };
    case 'active':
      return { type: 'active', connection: parseConnection(data.connection) };
  }
  throw new Error('本机 ADB 状态格式无效');
}

function parseShizuku(value: unknown): ShizukuStatus {
  const data = record(value, '缺少特权服务状态');
  if (data.type === 'unavailable') return { type: 'unavailable' };
  if (data.type === 'unsupported' && typeof data.version === 'number')
    return { type: 'unsupported', version: data.version };
  if (
    (data.type === 'permissionRequired' ||
      data.type === 'disconnected' ||
      data.type === 'connected') &&
    (data.source === 'shizuku' || data.source === 'sui') &&
    (data.identity === 'shell' || data.identity === 'root')
  )
    return { type: data.type, source: data.source, identity: data.identity };
  throw new Error('特权服务来源或身份无效');
}

function parseServices(value: unknown): PhoneControlService[] {
  if (
    !Array.isArray(value) ||
    value.some((item) => !PHONE_CONTROL_SERVICES.includes(item as PhoneControlService)) ||
    new Set(value).size !== value.length
  )
    throw new Error('可用操控方式格式无效');
  return PHONE_CONTROL_SERVICES.filter((service) => value.includes(service));
}

function parseAccessibility(value: unknown): AccessibilityStatus {
  const data = record(value, '缺少无障碍服务状态');
  switch (data.type) {
    case 'unsupported':
    case 'permissionRequired':
    case 'connecting':
    case 'connected':
      return { type: data.type };
  }
  throw new Error('无障碍服务状态格式无效');
}

export function parsePhoneControlStatus(value: unknown): PhoneControlStatus {
  const data = record(value, '手机控制状态格式无效');
  if (
    data.privilegedSource !== 'disabled' &&
    data.privilegedSource !== 'adb' &&
    data.privilegedSource !== 'shizuku'
  )
    throw new Error('未知的手机控制权限来源');
  if (typeof data.authorized !== 'boolean') throw new Error('缺少手机操控授权状态');
  if (typeof data.accessibilityEnabled !== 'boolean') throw new Error('缺少无障碍开关状态');
  const status: PhoneControlStatus = {
    authorized: data.authorized,
    services: parseServices(data.services),
    privilegedSource: data.privilegedSource,
    accessibilityEnabled: data.accessibilityEnabled,
    adb: parseAdb(data.adb),
    shizuku: parseShizuku(data.shizuku),
    accessibility: parseAccessibility(data.accessibility),
  };
  // ADB 能力状态是来源的投影，两者不一致说明宿主协议出错，不能猜测哪个为准。
  if (
    status.adb.type !== 'unsupported' &&
    (status.privilegedSource === 'adb') !== (status.adb.type === 'active')
  )
    throw new Error('本机 ADB 状态与权限来源不一致');
  if (
    status.services.includes('accessibility') !==
    (status.accessibilityEnabled && status.accessibility.type === 'connected')
  )
    throw new Error('无障碍服务状态与权限来源不一致');
  return status;
}

/** 部分 Android 设备没有可直达的设备信息页面。 */
export function isAdbDeviceInfoUnavailable(error: unknown) {
  return error instanceof BridgeRpcError && error.code === -32004;
}

export function createPhoneControlApi(client: Pick<BaseClient, 'rpc'>) {
  async function call(operation: string, params?: Record<string, unknown>) {
    return parsePhoneControlStatus(
      await client.rpc(`i-platform/phoneControl/${operation}`, params),
    );
  }
  return {
    status: () => call('status'),
    authorize: (authorized: boolean) => call('authorize', { authorized }),
    selectPrivilegedSource: (source: PhonePrivilegedSource) => call('select', { source }),
    setAccessibilityEnabled: (enabled: boolean) => call('accessibility/setEnabled', { enabled }),
    pairAdb: (code: string) => call('adb/pair', { code }),
    openAdbDeviceInfo: () => call('adb/openDeviceInfo'),
    openAdbSettings: () => call('adb/openSettings'),
    connectShizuku: (consent: PrivilegeIdentity) => call('shizuku/connect', { consent }),
    disconnectShizuku: () => call('shizuku/disconnect'),
  };
}
