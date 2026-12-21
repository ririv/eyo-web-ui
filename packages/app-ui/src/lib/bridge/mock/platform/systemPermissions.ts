import {
  SYSTEM_PERMISSION_IDS,
  type SystemPermissionId,
  type SystemPermissionState,
} from '$lib/android/systemPermissions';

export type SystemPermissionsMockScenario =
  | 'fresh'
  | 'denied'
  | 'allGranted'
  | 'accessibilityRestricted';

/**
 * 只模拟授权结果，不弹系统授权框，也不跳转系统设置；点一次授权即视为用户已同意。
 * 受限授权点一次只解除限制，再点一次才开启，对应先「允许受限设置」再去系统设置开启。
 */
export class MockSystemPermissions {
  private states = this.scenario('fresh');

  private scenario(scenario: SystemPermissionsMockScenario) {
    const states = new Map<SystemPermissionId, SystemPermissionState>([
      ['files', { type: 'missing', grant: 'settings' }],
      ['accessibility', { type: 'missing', grant: 'settings' }],
      ['overlay', { type: 'missing', grant: 'settings' }],
      ['notifications', { type: 'missing', grant: 'dialog' }],
      ['battery', { type: 'missing', grant: 'dialog' }],
    ]);
    switch (scenario) {
      case 'fresh':
        break;
      case 'denied':
        // 运行时权限被拒绝后系统不再弹框，只能去应用详情页。
        states.set('notifications', { type: 'missing', grant: 'settings' });
        states.set('files', { type: 'granted' });
        break;
      case 'allGranted':
        for (const id of SYSTEM_PERMISSION_IDS) states.set(id, { type: 'granted' });
        break;
      case 'accessibilityRestricted':
        states.set('accessibility', { type: 'missing', grant: 'restricted' });
        break;
    }
    return states;
  }

  setScenario(scenario: string) {
    if (!['fresh', 'denied', 'allGranted', 'accessibilityRestricted'].includes(scenario))
      throw new Error('未知的系统权限 Mock 场景');
    this.states = this.scenario(scenario as SystemPermissionsMockScenario);
  }

  granted(id: SystemPermissionId) {
    return this.states.get(id)?.type === 'granted';
  }

  handle(operation: string, params?: Record<string, unknown>) {
    switch (operation) {
      case 'status':
        break;
      case 'grant': {
        const id = params?.id as SystemPermissionId;
        const state = this.states.get(id);
        if (!state) throw new Error('Mock: 未知的系统权限');
        this.states.set(
          id,
          state.type === 'missing' && state.grant === 'restricted'
            ? { type: 'missing', grant: 'settings' }
            : { type: 'granted' },
        );
        break;
      }
      default:
        throw new Error('Mock: 不支持的系统权限操作');
    }
    return {
      permissions: SYSTEM_PERMISSION_IDS.map((id) => {
        const state = this.states.get(id)!;
        return state.type === 'missing'
          ? { id, state: 'missing', grant: state.grant }
          : { id, state: 'granted' };
      }),
    };
  }
}
