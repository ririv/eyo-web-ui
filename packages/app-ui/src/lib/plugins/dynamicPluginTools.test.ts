import { describe, expect, it } from 'vitest';
import {
  AppPluginRuntime,
  createDynamicClientPluginRunner,
  DynamicPluginRegistry,
  evaluateDynamicClientPlugin,
  UiSlot,
  validateDynamicClientPlugin,
} from '@ririv/app-plugin-runtime';
import type {
  AppServerClientToolCallParams,
  AppServerClientToolCallResponse,
} from '@ririv/codex-api';
import { AppUiToolRegistry } from '../appServer/runtime/app-ui-tools';
import {
  createDynamicPluginToolRegistrations,
  installDynamicPluginTools,
} from './dynamicPluginTools';
import { createAppThemeRuntime } from '../theme/definitions';
import { HTML_PREVIEW_MAX_BYTES } from '../interactivePreview/contentReader';
import { parseVisualizeMarker } from '@ririv/agent-ui';

function createRuntime(): AppPluginRuntime {
  return new AppPluginRuntime(createAppThemeRuntime());
}

function call(tool: string, args: Record<string, unknown>): AppServerClientToolCallParams {
  return {
    threadId: 'thread-1',
    turnId: 'turn-1',
    callId: `call-${tool}`,
    namespace: 'app_plugin',
    tool,
    arguments: args as AppServerClientToolCallParams['arguments'],
  };
}

function resultJson(response: AppServerClientToolCallResponse): Record<string, unknown> {
  const item = response.contentItems[0];
  if (!item || item.type !== 'inputText') throw new Error('动态工具没有返回文本结果');
  return JSON.parse(item.text) as Record<string, unknown>;
}

function resultText(response: AppServerClientToolCallResponse): string {
  const item = response.contentItems[0];
  if (!item || item.type !== 'inputText') throw new Error('动态工具没有返回文本结果');
  return item.text;
}

describe('app_plugin 动态工具', () => {
  it('完整保留 JSON-RPC 对象错误', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const registry = new DynamicPluginRegistry();
    const runner = createDynamicClientPluginRunner({
      runtime,
      registry,
      evaluate: evaluateDynamicClientPlugin,
    });
    const tools = new AppUiToolRegistry();
    installDynamicPluginTools(
      tools,
      createDynamicPluginToolRegistrations({
        registry,
        runner,
        approval: { request: async () => 'accept' },
        validateSource: validateDynamicClientPlugin,
        waitUntilRegistryReady: async () => {
          throw {
            code: -32601,
            message: 'Method not supported',
            data: { method: 'ext/pluginPackage/review' },
          };
        },
      }),
    );

    const response = await tools.handle(call('inspect_api', {}));

    expect(response.success).toBe(false);
    expect(resultText(response)).toBe(
      '{"code":-32601,"message":"Method not supported","data":{"method":"ext/pluginPackage/review"}}',
    );
  });

  it('通过 define、run、stop 完成 Client 插件生命周期', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const registry = new DynamicPluginRegistry((prefix) => `${prefix}-test`);
    const runner = createDynamicClientPluginRunner({
      runtime,
      registry,
      evaluate: evaluateDynamicClientPlugin,
    });
    const tools = new AppUiToolRegistry();
    const registrations = createDynamicPluginToolRegistrations({
      registry,
      runner,
      approval: { request: async () => 'accept' },
      validateSource: validateDynamicClientPlugin,
      waitUntilRegistryReady: async () => undefined,
    });
    const uninstallTools = installDynamicPluginTools(tools, registrations);

    const namespace = tools.specs()[0];
    expect(namespace).toMatchObject({
      type: 'namespace',
      name: 'app_plugin',
    });
    if (namespace?.type !== 'namespace') throw new Error('缺少 app_plugin 命名空间');
    expect(namespace.tools.map((tool) => tool.name)).toEqual([
      'inspect_api',
      'define',
      'export_package',
      'import_package',
      'inspect',
      'run',
      'stop',
      'undefine',
    ]);

    const apiResponse = await tools.handle(call('inspect_api', {}));
    expect(apiResponse.success).toBe(true);
    const api = resultJson(apiResponse);
    expect(api).toMatchObject({
      api: {
        uiSlots: 'ctx.uiSlots',
        theme: 'ctx.theme',
        assetUrl: 'api.assets.url("./assets/file.ext")',
      },
    });
    expect(api.lifecycle).toContain('ctx.uiSlots.register(ctx, registration)');
    expect(api.lifecycle).toContain('ctx.theme.registerTheme(ctx, theme)');
    expect(api.clientExample).toContain('ctx.uiSlots.register(ctx,');
    expect(api.backgroundExample).toContain('api.UiSlot.ShellBackground');
    expect(api.themeExample).toContain('ctx.theme.registerTheme(ctx,');
    // 应用、代码、聊天排版和事件颜色的 token 都在同一张表里。
    expect(api.themeTokens).toEqual(
      expect.arrayContaining(
        ['--color-accent', '--color-code-keyword', '--chat-body-line-height', '--color-chat-event-exec'].map(
          (variable) => expect.objectContaining({ variable }),
        ),
      ),
    );
    const slotNames = (api.slots as Array<{ name: string }>).map((slot) => slot.name);
    expect(slotNames).toEqual([
      'shell.background',
      'mainContent.background',
      'rightPanel.content',
      'startup.visual',
    ]);
    expect(slotNames).not.toEqual(
      expect.arrayContaining([
        'tool.call.toolview',
        'conversation.input.overlay',
        'conversation.chat.turnTail',
        'settings.section',
      ]),
    );
    expect(api.themeTokens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ variable: '--color-bg-primary' }),
        expect.objectContaining({ variable: '--color-main-content-background' }),
      ]),
    );
    expect(api.scope).toContain('never into conversation tool records');
    expect(api.conversationContent).toMatchObject({
      runtime: 'isolated sandbox HTML',
      source: { type: 'localFile', maxBytes: HTML_PREVIEW_MAX_BYTES, remoteFiles: false },
    });
    const contentContract = api.conversationContent as { markerExample: string };
    expect(parseVisualizeMarker(contentContract.markerExample)).toEqual({
      type: 'file',
      path: '/absolute/path/card.html',
      title: 'Interactive card',
      mode: 'normal',
    });

    const defineResponse = await tools.handle(
      call('define', {
        plugin: { type: 'new', prefix: 'pet' },
        name: { en: 'Pet', zh: '宠物' },
        purpose: { en: 'Show a pet', zh: '显示宠物' },
        appearance: { type: 'emoji', value: '🐋' },
        capabilities: ['uiSlots'],
        code: {
          client: `return { apply(ctx) { ctx.uiSlots.register(ctx, { name: api.UiSlot.ShellBackground, id: api.pluginId + ".pet", renderer: { mount() {} } }) } }`,
        },
        assets: [
          {
            path: './assets/pet.svg',
            mediaType: 'image/svg+xml',
            encoding: 'utf8',
            content: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          },
        ],
      }),
    );
    expect(defineResponse.success).toBe(true);
    const defined = resultJson(defineResponse);
    expect(defined).toMatchObject({
      type: 'defined',
      pluginId: 'pet-test',
      packageId: 'pet-test@1',
    });

    const exported = resultJson(
      await tools.handle(call('export_package', { pluginId: 'pet-test', packageId: 'pet-test@1' })),
    );
    expect(exported.fileName).toBe('pet-test.infinity-plugin.json');
    const imported = resultJson(
      await tools.handle(call('import_package', { prefix: 'copy', bundle: exported.bundle })),
    );
    expect(imported).toMatchObject({
      type: 'imported',
      pluginId: 'copy-test',
      packageId: 'copy-test@1',
      running: false,
    });
    expect(registry.getOwnedPackage('thread-1', 'copy-test', 'copy-test@1').assets).toHaveLength(1);

    const runResponse = await tools.handle(
      call('run', {
        pluginId: 'pet-test',
        packageId: 'pet-test@1',
        mode: 'run',
      }),
    );
    expect(runResponse.success).toBe(true);
    expect(resultJson(runResponse)).toMatchObject({
      type: 'running',
      pluginId: 'pet-test',
      packageId: 'pet-test@1',
      name: { en: 'Pet', zh: '宠物' },
    });
    expect(runtime.uiSlots.list(UiSlot.ShellBackground).map((entry) => entry.id)).toEqual([
      'pet-test.pet',
    ]);

    const stopResponse = await tools.handle(call('stop', { pluginId: 'pet-test' }));
    expect(stopResponse.success).toBe(true);
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toEqual([]);

    uninstallTools();
    expect(tools.specs()).toEqual([]);
    await runtime.dispose();
  });
});
