import { onDestroy, untrack } from 'svelte';
import { safeErrorKind } from '@ririv/shared-kit';
import { createSystemPermissionsApi, type SystemPermissionGrant, type SystemPermission } from '$lib/android/systemPermissions';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';

type Grant = Exclude<SystemPermissionGrant, 'restricted'>;
type GrantTarget = { path: string; grant: Grant };
type DirectoryState =
  | { type: 'idle' | 'picking' | 'checking' }
  | { type: 'failed'; message: string }
  | ({ type: 'needsPermission'; grantFailed: boolean } & GrantTarget)
  | ({ type: 'openingPermission' | 'awaitingPermission' } & GrantTarget);

function filesPermission(permissions: SystemPermission[]) {
  return permissions.find((item) => item.id === 'files')!.state;
}

/** Keeps the chosen local project path while Android hands control to Settings. */
export function createLocalProjectDirectory(
  bridge: Pick<BridgeClient, 'pickDirectory' | 'readDirectory' | 'rpc'>,
  { isAndroid, onSelect, onCancel }: {
    isAndroid: () => boolean;
    onSelect: (path: string) => void;
    onCancel?: () => void;
  },
) {
  const permissions = createSystemPermissionsApi(bridge);
  let state = $state.raw<DirectoryState>({ type: 'idle' });
  let destroyed = false;
  onDestroy(() => { destroyed = true; });

  function fail(error: unknown, message: string) {
    if (destroyed) return;
    console.warn('本机项目目录选择失败', safeErrorKind(error));
    state = { type: 'failed', message };
  }

  async function verify(path: string, mayRequestPermission: boolean) {
    state = { type: 'checking' };
    try {
      // SAF 授予所选目录的 URI 权限，不能代替执行环境对普通路径的访问权限。
      // https://developer.android.com/training/data-storage/manage-all-files
      const listing = await bridge.readDirectory(null, path);
      if (destroyed) return;
      state = { type: 'idle' };
      onSelect(listing.path);
    } catch (error) {
      if (destroyed) return;
      if (mayRequestPermission && isAndroid()) {
        try {
          const permission = filesPermission(await permissions.status());
          if (destroyed) return;
          if (permission.type === 'missing' && permission.grant !== 'restricted') {
            state = { type: 'needsPermission', path, grant: permission.grant, grantFailed: false };
            return;
          }
        } catch (statusError) {
          console.warn('读取项目文件权限状态失败', safeErrorKind(statusError));
        }
      }
      fail(error, m.project_folder_unavailable());
    }
  }

  async function pick() {
    if (state.type === 'picking' || state.type === 'checking' || state.type === 'openingPermission') return;
    state = { type: 'picking' };
    let path: string | null;
    try {
      path = await bridge.pickDirectory();
    } catch (error) {
      fail(error, m.project_folder_pick_failed());
      return;
    }
    if (destroyed) return;
    if (path === null) {
      state = { type: 'idle' };
      onCancel?.();
    } else await verify(path, true);
  }

  async function grant() {
    if (state.type !== 'needsPermission' && state.type !== 'awaitingPermission') return;
    const target = { path: state.path, grant: state.grant };
    state = { type: 'openingPermission', ...target };
    try {
      const permission = filesPermission(await permissions.grant('files'));
      if (destroyed) return;
      if (permission.type === 'granted') await verify(target.path, false);
      else if (permission.type === 'missing' && permission.grant === 'settings') {
        state = { type: 'awaitingPermission', path: target.path, grant: permission.grant };
      } else {
        state = { type: 'needsPermission', ...target, grantFailed: false };
      }
    } catch (error) {
      if (destroyed) return;
      console.warn('无法打开项目文件授权', safeErrorKind(error));
      state = { type: 'needsPermission', ...target, grantFailed: true };
    }
  }

  $effect(() => {
    const pending = state;
    if (pending.type !== 'awaitingPermission') return;
    const target = { path: pending.path, grant: pending.grant };
    let checking = false;
    async function refresh() {
      if (document.hidden || checking || state !== pending || destroyed) return;
      checking = true;
      try {
        const permission = filesPermission(await permissions.status());
        if (!destroyed && state === pending && permission.type === 'granted') {
          await verify(target.path, false);
        }
      } catch (error) {
        if (!destroyed && state === pending) {
          console.warn('无法刷新项目文件授权', safeErrorKind(error));
          state = { type: 'needsPermission', ...target, grantFailed: true };
        }
      } finally {
        checking = false;
      }
    }
    // 特殊访问在系统设置里完成，没有授权回调。回前台立即查，前台期间补查状态变化。
    document.addEventListener('visibilitychange', refresh);
    const poll = window.setInterval(refresh, 1500);
    untrack(() => void refresh());
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(poll);
    };
  });

  return {
    get state() { return state; },
    get busy() { return state.type === 'picking' || state.type === 'checking' || state.type === 'openingPermission'; },
    clear() { state = { type: 'idle' }; },
    pick,
    grant,
  };
}

export type LocalProjectDirectory = ReturnType<typeof createLocalProjectDirectory>;
