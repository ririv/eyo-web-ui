/** 持久化只声明认证方式和私钥路径，不包含凭据。 */
export type SshProfileAuthentication =
  | { type: 'password' }
  | { type: 'privateKeyFile'; path: string };

export type SshProfileHostVerification =
  | { type: 'firstUse' }
  | { type: 'sha256Fingerprint'; fingerprint: string }
  | { type: 'knownHostsFile'; path: string };

export type SshProfileExecutionMode =
  | { type: 'direct' }
  | { type: 'codexExecServer'; remoteCommand: string };

export type MacScreenSharingAuth = 'reuseSshPassword' | 'prompt';

export type SshConnectionProfile = {
  id: string;
  displayName?: string;
  host: string;
  port: number;
  username: string;
  authentication: SshProfileAuthentication;
  hostKeyVerification: SshProfileHostVerification;
  mode: SshProfileExecutionMode;
  remoteDesktopPort?: number;
  macScreenSharingAuth?: MacScreenSharingAuth;
  connectTimeoutMs: number;
  keepaliveIntervalMs: number;
  keepaliveMax: number;
};

export type SshConnectionProfileInput = Omit<SshConnectionProfile, 'id'>;

/** 审批前的草稿允许没有用户名；持久化的配置必须包含确认后的用户名。 */
export type SshConnectionDraft = Omit<SshConnectionProfile, 'username'> & {
  username: string | null;
};

export type SshConnectionTarget =
  | { type: 'new'; profile: SshConnectionDraft }
  | { type: 'saved'; profile: SshConnectionProfile };

/** 返回用户名称；未命名配置使用稳定的 SSH 目标标识。 */
export function sshConnectionProfileLabel(
  profile: Pick<SshConnectionDraft, 'displayName' | 'username' | 'host' | 'port'>,
): string {
  return (
    profile.displayName ??
    `${profile.username ? `${profile.username}@` : ''}${profile.host}:${profile.port}`
  );
}
