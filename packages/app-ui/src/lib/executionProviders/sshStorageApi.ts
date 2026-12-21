import type { BridgeClient } from '../appServer';
import type { SshConnectionProfile, SshConnectionProfileInput } from './sshConnectionProfile';

export type TrustedSshHost = {
  host: string;
  port: number;
  algorithm: string;
  sha256Fingerprint: string;
};

export const SSH_STORAGE_METHOD = 'ext/ssh/storage';

export type SshPasswordStatus =
  | { type: 'unsupported' }
  | { type: 'unavailable'; message: string }
  | { type: 'notSaved' }
  | { type: 'saved' };

export type SshStorageRequest =
  | { type: 'listProfiles' }
  | { type: 'createProfile'; profile: SshConnectionProfileInput }
  | { type: 'updateProfile'; id: string; profile: SshConnectionProfileInput }
  | { type: 'removeProfile'; id: string }
  | { type: 'forgetHostTrust'; host: string; port: number }
  | { type: 'passwordStatus'; id: string | null }
  | { type: 'forgetPassword'; id: string };

export function createSshStorageApi(client: Pick<BridgeClient, 'rpc'>) {
  const request = <T>(params: SshStorageRequest) => client.rpc<T>(SSH_STORAGE_METHOD, params);
  return {
    list: () => request<SshConnectionProfile[]>({ type: 'listProfiles' }),
    create: (profile: SshConnectionProfileInput) =>
      request<SshConnectionProfile>({ type: 'createProfile', profile }),
    update: (id: string, profile: SshConnectionProfileInput) =>
      request<SshConnectionProfile>({ type: 'updateProfile', id, profile }),
    remove: async (id: string) => {
      await request<Record<string, never>>({ type: 'removeProfile', id });
    },
    forgetHost: async (host: string, port: number) => {
      await request<Record<string, never>>({ type: 'forgetHostTrust', host, port });
    },
    passwordStatus: (id: string | null) => request<SshPasswordStatus>({ type: 'passwordStatus', id }),
    forgetPassword: async (id: string) => {
      await request<Record<string, never>>({ type: 'forgetPassword', id });
    },
  };
}
