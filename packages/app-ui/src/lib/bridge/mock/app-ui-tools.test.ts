import { describe, expect, it } from 'vitest';
import { appUiTools, REGISTER_APP_UI_TOOLS } from '../../appServer/runtime/app-ui-tools';
import { MOCK_CALL_APP_UI_TOOL, mockAppUiToolRoutes } from './app-ui-tools';
import { MockRpcRouter } from './rpc';

describe('Web 工具 Mock', () => {
  it('登记后通过与宿主相同的页面请求分发，更新清单后不再执行已移除的工具', async () => {
    const router = new MockRpcRouter([mockAppUiToolRoutes()]);
    const register = router.find(REGISTER_APP_UI_TOOLS)!;
    const call = router.find(MOCK_CALL_APP_UI_TOOL)!;
    const params = {
      threadId: 'mock-existing-thread', turnId: 'turn', callId: 'call',
      namespace: 'app_plugin', tool: 'inspect_test_fixture', arguments: {},
    };
    const unregister = appUiTools.register({
      namespace: 'app_plugin',
      namespaceDescription: 'Test fixture',
      spec: {
        type: 'function',
        name: params.tool,
        description: 'Read the test fixture',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        deferLoading: false,
      },
      handle: () => ({ success: true, contentItems: [] }),
    });
    try {
      register({ tools: appUiTools.specs() }, REGISTER_APP_UI_TOOLS);
      await expect(call(params, MOCK_CALL_APP_UI_TOOL)).resolves.toMatchObject({ success: true });
      register({ tools: [] }, REGISTER_APP_UI_TOOLS);
      expect(() => call(params, MOCK_CALL_APP_UI_TOOL)).toThrow('Mock Web 工具未注册');
    } finally {
      unregister();
    }
  });
});
