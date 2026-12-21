import { parseExecutionEnvironmentId } from '../executionProviders/executionEnvironment';
import {
  sshConnectionProfileLabel,
  type SshConnectionProfile,
} from '../executionProviders/sshConnectionProfile';
import type { ConnectedExecutionProvider } from '../appServer/api/execution-providers';
import * as m from '../paraglide/messages.js';

/** 只读取本地已知名称，侧栏展示不能触发连接或认证。 */
export function workspaceEnvironmentLabel(
  environmentId: string | null,
  profiles: SshConnectionProfile[],
  connected: ConnectedExecutionProvider[],
): string {
  if (environmentId === null) return m.execution_environment_local();
  const environment = parseExecutionEnvironmentId(environmentId);
  switch (environment.type) {
    case 'local':
      return m.execution_environment_local();
    case 'termux':
      return 'Termux';
    case 'ssh': {
      const profile = profiles.find((item) => item.id === environment.profileId);
      return profile
        ? sshConnectionProfileLabel(profile)
        : m.workspace_environment_removed();
    }
    case 'externalRuntime': {
      const provider = connected.find((item) => item.environmentId === environmentId);
      return provider ? provider.displayName : m.workspace_environment_disconnected();
    }
  }
}
