import type { BridgeClient } from '../appServer';
import { MockSshStorage } from '../bridge/mock/platform/sshStorage';
import { ExecutionEnvironmentService } from './executionEnvironmentService';
import { SSH_STORAGE_METHOD, type SshStorageRequest } from './sshStorageApi';
import { createSshConnectionOrder } from './sshConnectionOrder';

export function testExecutionEnvironmentService(
  bridge: BridgeClient,
  storage = new MockSshStorage(),
  orderEntries = new Map<string, string>(),
) {
  const client = {
    ...bridge,
    rpc: async (method: string, request: SshStorageRequest) => {
      if (method !== SSH_STORAGE_METHOD) throw new Error(`Unexpected RPC: ${method}`);
      return storage.handle(request);
    },
  } as BridgeClient;
  return new ExecutionEnvironmentService(client, createSshConnectionOrder({
    getItem: (key) => orderEntries.get(key) ?? null,
    setItem: (key, value) => { orderEntries.set(key, value); },
  }));
}
