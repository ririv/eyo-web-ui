/** 业务层执行环境；协议层的字符串 ID 只在边界处解析。 */
export type ExecutionEnvironment =
  | { type: 'local' }
  | { type: 'termux'; providerId: string }
  | { type: 'ssh'; profileId: string }
  | { type: 'externalRuntime'; providerId: string };

export function executionEnvironmentId(environment: ExecutionEnvironment): string {
  switch (environment.type) {
    case 'local':
      return 'local';
    case 'termux':
      return environment.providerId;
    case 'ssh':
      return `ssh:${encodeURIComponent(environment.profileId)}`;
    case 'externalRuntime':
      return environment.providerId;
  }
}

export function parseExecutionEnvironmentId(environmentId: string): ExecutionEnvironment {
  if (environmentId === 'local') return { type: 'local' };
  if (environmentId === 'local:termux') {
    return { type: 'termux', providerId: environmentId };
  }
  if (environmentId.startsWith('ssh:')) {
    const profileId = decodeURIComponent(environmentId.slice('ssh:'.length));
    if (!profileId) throw new TypeError('SSH 执行环境缺少配置 ID');
    return { type: 'ssh', profileId };
  }
  if (!environmentId.trim()) throw new TypeError('执行环境 ID 不能为空');
  return { type: 'externalRuntime', providerId: environmentId };
}

/** 这两个 Android 宿主注册的 ID 族共享设备，仍保留各自的实际工作目录。 */
export function isOnDeviceExecutor(environmentId: string): boolean {
  return environmentId.startsWith('local:') && environmentId.length > 'local:'.length;
}

/** 从持久记录读取旧执行器 ID，发给宿主的始终是新 ID。 */
export function savedExecutionEnvironmentId(environmentId: string): string {
  if (environmentId === 'android:termux') return 'local:termux';
  const oldRuntimePrefix = 'android:runtime:';
  return environmentId.startsWith(oldRuntimePrefix)
    ? `local:runtime:${environmentId.slice(oldRuntimePrefix.length)}`
    : environmentId;
}
