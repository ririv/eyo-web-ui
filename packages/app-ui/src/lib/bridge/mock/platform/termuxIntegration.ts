import type { SystemPermissionState } from '$lib/android/systemPermissions';
import type { TermuxExternalAppsState } from '$lib/android/termuxIntegration';

const SCENARIOS = [
  'notInstalled',
  'needsPermission',
  'denied',
  'needsExternalApps',
  'ready',
] as const;
export type TermuxIntegrationMockScenario = (typeof SCENARIOS)[number];

/**
 * 只模拟引导结果，不跳转应用商店、不打开 Termux。
 * 「安装」即视为装好；「打开 Termux」即视为用户已在 Termux 中运行了开启命令。
 */
export class MockTermuxIntegration {
  installed = true;
  private permission: SystemPermissionState = { type: 'granted' };
  private externalAppsAllowed = true;
  private externalApps: TermuxExternalAppsState = { type: 'allowed' };

  setScenario(scenario: string) {
    if (!SCENARIOS.includes(scenario as TermuxIntegrationMockScenario))
      throw new Error('未知的 Termux 集成 Mock 场景');
    this.installed = scenario !== 'notInstalled';
    this.permission =
      scenario === 'needsPermission' || scenario === 'notInstalled'
        ? { type: 'missing', grant: 'dialog' }
        : scenario === 'denied'
          ? { type: 'missing', grant: 'settings' }
          : { type: 'granted' };
    this.externalAppsAllowed = scenario === 'ready';
    this.externalApps = scenario === 'ready' ? { type: 'allowed' } : { type: 'unverified' };
  }

  async handle(operation: string) {
    switch (operation) {
      case 'status':
        return this.status();
      case 'prepareSession':
        if (this.installed && this.permission.type === 'missing' && this.permission.grant === 'dialog') {
          this.permission = { type: 'granted' };
        }
        return this.status();
      case 'grant':
        if (!this.installed) throw new Error('Mock: Termux 未安装');
        this.permission = { type: 'granted' };
        this.externalApps = { type: 'unverified' };
        return this.status();
      case 'verify':
        if (!this.installed || this.permission.type !== 'granted')
          throw new Error('Mock: 需要先授予 Termux 执行命令权限');
        await new Promise((resolve) => setTimeout(resolve, 600));
        this.externalApps = this.externalAppsAllowed ? { type: 'allowed' } : { type: 'blocked' };
        return this.status();
      case 'open':
        if (!this.installed) throw new Error('Mock: Termux 未安装');
        this.externalAppsAllowed = true;
        this.externalApps = { type: 'unverified' };
        return this.status();
      case 'install':
        this.installed = true;
        return {};
      default:
        throw new Error('Mock: 不支持的 Termux 集成操作');
    }
  }

  private status() {
    if (!this.installed) return { installed: false };
    const permission = this.permission;
    return {
      installed: true,
      permission:
        permission.type === 'missing'
          ? { state: 'missing', grant: permission.grant }
          : { state: 'granted' },
      externalApps: { state: this.externalApps.type },
    };
  }
}
