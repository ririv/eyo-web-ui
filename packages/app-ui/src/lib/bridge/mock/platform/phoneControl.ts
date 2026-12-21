import type {
  AdbConnection,
  PhoneControlService,
  PhoneControlStatus,
  PhonePrivilegedSource,
  ShizukuStatus,
} from '$lib/android/phoneControl';
import { randomId } from '@ririv/shared-kit';
import type { PendingPhoneControlApproval } from '$lib/android/phoneControlApproval';

export type PhoneControlMockScenario =
  | 'unavailable'
  | 'shizukuShell'
  | 'shizukuRoot'
  | 'suiRoot'
  | 'adbUnsupported'
  | 'adbWaitingForWireless'
  | 'adbPairingRequired'
  | 'accessibilityUnsupported';

/**
 * 只模拟授权、来源选择、配对和授权结果，不连接设备，也不执行命令。配对码固定为 123456。
 * 无障碍属于系统权限，由调用方注入当前是否已开启，用于计算可用操控方式。
 */
export class MockPhoneControl {
  private pending: PendingPhoneControlApproval | null = null;
  private authorized = true;
  private source: PhonePrivilegedSource = 'disabled';
  private accessibilityEnabled = false;
  private adbSupported = true;
  private accessibilitySupported = true;
  private adbConnection: AdbConnection = { type: 'pairingRequired' };
  // 默认已检测到 Shizuku；「未检测到」由 Mock 场景切换。
  private shizuku: ShizukuStatus = {
    type: 'permissionRequired',
    source: 'shizuku',
    identity: 'shell',
  };

  setScenario(scenario: string) {
    this.adbSupported = scenario !== 'adbUnsupported';
    this.accessibilitySupported = scenario !== 'accessibilityUnsupported';
    switch (scenario as PhoneControlMockScenario) {
      case 'unavailable':
        this.shizuku = { type: 'unavailable' };
        break;
      case 'shizukuShell':
        this.shizuku = { type: 'permissionRequired', source: 'shizuku', identity: 'shell' };
        break;
      case 'shizukuRoot':
        this.shizuku = { type: 'permissionRequired', source: 'shizuku', identity: 'root' };
        break;
      case 'suiRoot':
        this.shizuku = { type: 'permissionRequired', source: 'sui', identity: 'root' };
        break;
      case 'adbUnsupported':
        if (this.source === 'adb') this.source = 'disabled';
        break;
      case 'adbWaitingForWireless':
        this.source = 'adb';
        this.adbConnection = { type: 'waitingForWireless' };
        break;
      case 'adbPairingRequired':
        this.source = 'adb';
        this.adbConnection = { type: 'pairingRequired' };
        break;
      case 'accessibilityUnsupported':
        this.accessibilityEnabled = false;
        break;
      default:
        throw new Error('未知的手机控制 Mock 场景');
    }
  }

  constructor(private accessibilityGranted: () => boolean = () => false) {}

  requestApproval(threadId: string, source: unknown, scenario: string) {
    if (this.pending) throw new Error('已有手机控制授权在等待确认');
    this.setScenario(scenario);
    if (source !== 'adb' && source !== 'shizuku') throw new Error('未知的手机控制来源');
    let request: PendingPhoneControlApproval['request'];
    if (source === 'adb') {
      if (!this.adbSupported) throw new Error('Mock: 系统不支持本机 ADB');
      request = { type: 'adb', threadId };
    } else {
      const api = this.shizuku;
      if (api.type === 'unavailable' || api.type === 'unsupported')
        throw new Error('Mock: 特权服务不可用');
      request = { type: 'shizuku', threadId, product: api.source, identity: api.identity };
    }
    this.handle('select', { source: 'disabled' });
    this.handle('authorize', { authorized: false });
    const requestId = randomId();
    this.pending = { requestId, request };
    return { requestId };
  }

  pendingApproval(threadId: string) {
    return this.pending?.request.threadId === threadId ? this.pending : null;
  }

  approval(threadId: string, params?: Record<string, unknown>) {
    const pending = this.pendingApproval(threadId);
    if (params?.type !== 'decide' || !pending || pending.requestId !== params.requestId)
      throw new Error('手机控制授权请求已结束');
    if (params.decision !== 'accept' && params.decision !== 'decline')
      throw new Error('无效的确认答复');
    if (params.decision === 'accept') {
      const request = pending.request;
      this.handle('select', { source: request.type });
      if (request.type === 'shizuku') this.handle('shizuku/connect', { consent: request.identity });
      this.handle('authorize', { authorized: true });
    }
    this.pending = null;
    return {};
  }

  private status(): PhoneControlStatus {
    const services: PhoneControlService[] = [];
    const accessibility = this.accessibilitySupported
      ? this.accessibilityGranted()
        ? ('connected' as const)
        : ('permissionRequired' as const)
      : ('unsupported' as const);
    if (this.accessibilityEnabled && accessibility === 'connected')
      services.push('accessibility');
    if (this.source === 'adb' && this.adbConnection.type === 'connected') services.push('adb');
    if (this.source === 'shizuku' && this.shizuku.type === 'connected') services.push('shizuku');
    return structuredClone({
      authorized: this.authorized,
      services,
      privilegedSource: this.source,
      accessibilityEnabled: this.accessibilityEnabled,
      adb: !this.adbSupported
        ? { type: 'unsupported' }
        : this.source === 'adb'
          ? { type: 'active', connection: this.adbConnection }
          : { type: 'inactive' },
      shizuku: this.shizuku,
      accessibility: { type: accessibility },
    });
  }

  handle(operation: string, params?: Record<string, unknown>): PhoneControlStatus {
    switch (operation) {
      case 'status':
      case 'adb/openDeviceInfo':
      case 'adb/openSettings':
        break;
      case 'authorize':
        if (typeof params?.authorized !== 'boolean') throw new Error('Mock: 缺少授权值');
        this.authorized = params.authorized;
        break;
      case 'select': {
        const next = params?.source;
        if (next !== 'disabled' && next !== 'adb' && next !== 'shizuku')
          throw new Error('Mock: 未知权限来源');
        if (next === 'adb' && !this.adbSupported) throw new Error('Mock: 系统不支持本机 ADB');
        if (this.source === 'shizuku' && next !== 'shizuku' && this.shizuku.type === 'connected')
          this.shizuku = { ...this.shizuku, type: 'disconnected' };
        this.source = next;
        break;
      }
      case 'accessibility/setEnabled': {
        const enabled = params?.enabled;
        if (typeof enabled !== 'boolean') throw new Error('Mock: 缺少无障碍开关状态');
        if (enabled && !this.accessibilitySupported)
          throw new Error('Mock: 当前版本不支持无障碍主屏控制');
        this.accessibilityEnabled = enabled;
        break;
      }
      case 'adb/pair':
        if (this.source !== 'adb') throw new Error('Mock: 请先选择本机 ADB');
        if (this.adbConnection.type === 'waitingForWireless')
          throw new Error('Mock: 未发现无线调试服务');
        if (!params || Object.keys(params).length !== 1 || !('code' in params))
          throw new Error('Mock: 配对只接受配对码');
        if (params.code !== '123456') throw new Error('Mock: 配对码应为 123456');
        this.adbConnection = { type: 'connected', port: 37002 };
        break;
      case 'shizuku/connect': {
        if (this.source !== 'shizuku') throw new Error('Mock: 请先选择 Shizuku/Sui');
        const api = this.shizuku;
        if (api.type === 'unavailable' || api.type === 'unsupported')
          throw new Error('Mock: 服务不可用');
        if (params?.consent !== api.identity)
          throw new Error('Mock: 授权身份不一致，不能自动升级 root');
        this.shizuku = { type: 'connected', source: api.source, identity: api.identity };
        break;
      }
      case 'shizuku/disconnect': {
        const api = this.shizuku;
        if (api.type !== 'connected') throw new Error('Mock: 尚未连接');
        this.shizuku = { ...api, type: 'disconnected' };
        break;
      }
      default:
        throw new Error('Mock: 不支持的手机控制操作');
    }
    return this.status();
  }
}
