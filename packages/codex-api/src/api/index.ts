import { createAccountApi } from './account';
import { createConfigApi } from './config';
import { createThreadApi } from './thread';
import type { CodexRpcClient } from '../rpc';

export { createAccountApi } from './account';
export type { AccountApi } from './account';
export { createConfigApi } from './config';
export type { ConfigApi } from './config';
export { createThreadApi } from './thread';
export type { ThreadApi } from './thread';

/** 组合 Codex app-server 的领域 API，不引入任何界面副作用。 */
export function createCodexApi(client: CodexRpcClient) {
  return Object.assign(
    {},
    createAccountApi(client),
    createConfigApi(client),
    createThreadApi(client),
  );
}

export type CodexApi = ReturnType<typeof createCodexApi>;
