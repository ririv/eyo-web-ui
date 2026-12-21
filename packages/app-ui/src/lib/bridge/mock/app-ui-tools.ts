import type {
  AppServerClientToolCallParams,
  AppServerClientToolCallResponse,
  AppServerClientToolSpec,
} from '@ririv/codex-api';
import { CALL_APP_UI_TOOL, REGISTER_APP_UI_TOOLS } from '../../appServer/runtime/app-ui-tools';
import { handleServerRequest } from '../../appServer/runtime/server-requests';
import { mockRpcRoutes } from './rpc';

export const MOCK_CALL_APP_UI_TOOL = 'mock/appUiTools/call';

export function mockAppUiToolRoutes() {
  let catalog: AppServerClientToolSpec[] = [];
  return mockRpcRoutes([
    [REGISTER_APP_UI_TOOLS, (params) => {
      if (!Array.isArray(params?.tools)) throw new TypeError('Mock Web 工具注册需要工具清单');
      catalog = params.tools;
      return null;
    }],
    [MOCK_CALL_APP_UI_TOOL, (params) => {
      const call = params as AppServerClientToolCallParams;
      const namespace = catalog.find(
        (spec) => spec.type === 'namespace' && spec.name === call.namespace,
      );
      if (namespace?.type !== 'namespace' || !namespace.tools.some((tool) => tool.name === call.tool)) {
        throw new Error(`Mock Web 工具未注册：${call.namespace}.${call.tool}`);
      }
      return new Promise<AppServerClientToolCallResponse>((resolve, reject) => {
        handleServerRequest({
          jsonrpc: '2.0', id: call.callId, method: CALL_APP_UI_TOOL, params: call,
        }, (payload) => {
          const reply = JSON.parse(payload);
          if (reply.error) reject(new Error(reply.error.message));
          else resolve(reply.result);
        });
      });
    }],
  ]);
}
