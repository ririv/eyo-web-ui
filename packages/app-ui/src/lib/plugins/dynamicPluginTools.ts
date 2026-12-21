import {
  APP_PLUGIN_CAPABILITIES,
  parseAppPluginCapabilities,
  parseDynamicClientPluginBundleJson,
  stringifyDynamicClientPluginBundle,
  UI_SLOT_DEFINITIONS,
  type DynamicClientPluginRunner,
  type DynamicPluginRegistry,
  type DynamicClientPackage,
  type DynamicPluginAppearance,
  type DynamicPluginAsset,
  type DynamicPluginRunMode,
  type DynamicPluginCode,
  type DynamicPluginSelection,
  type AppPluginCapability,
  type LocalizedText,
} from '@ririv/app-plugin-runtime';
import type {
  AppServerClientToolCallParams,
  AppServerClientToolCallResponse,
} from '@ririv/codex-api';
import { HTML_PREVIEW_MAX_BYTES } from '../interactivePreview/contentReader';
import {
  type AppUiToolRegistry,
  type ClientToolRegistration,
} from '../appServer/runtime/app-ui-tools';

const APP_PLUGIN_NAMESPACE = 'app_plugin';
const APP_PLUGIN_NAMESPACE_DESCRIPTION =
  'Tools for application interface extensions: themes, overlays and side panels. Agent tools use MCP. For interactive answer content, use sandbox HTML. Call inspect_api for the contracts.';

type JsonObject = Record<string, unknown>;

export type DynamicPluginApprovalDecision = 'accept' | 'decline';

export type DynamicPluginApprovalRequest = Readonly<{
  threadId: string;
  pluginId: string;
  packageId: string;
  name: LocalizedText;
  purpose: LocalizedText;
  capabilities: readonly AppPluginCapability[];
  code: DynamicPluginCode;
  assets: readonly Readonly<{
    path: string;
    mediaType: string;
    encoding: DynamicPluginAsset['encoding'];
  }>[];
}>;

export interface DynamicPluginApprovalProvider {
  request(request: DynamicPluginApprovalRequest): Promise<DynamicPluginApprovalDecision>;
}

function objectValue(value: unknown, label: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} 必须是对象`);
  }
  return value as JsonObject;
}

function stringValue(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label} 必须是非空字符串`);
  return value;
}

function localizedText(value: unknown, label: string): LocalizedText {
  const object = objectValue(value, label);
  return {
    en: stringValue(object.en, `${label}.en`),
    zh: stringValue(object.zh, `${label}.zh`),
  };
}

function appearance(value: unknown): DynamicPluginAppearance {
  const object = objectValue(value, 'appearance');
  if (object.type !== 'emoji') throw new Error('appearance.type 必须是 emoji');
  return { type: 'emoji', value: stringValue(object.value, 'appearance.value') };
}

function assets(value: unknown): DynamicPluginAsset[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('assets 必须是数组');
  const paths = new Set<string>();
  return value.map((item, index) => {
    const label = `assets[${index}]`;
    const object = objectValue(item, label);
    const path = stringValue(object.path, `${label}.path`);
    if (!path.startsWith('./assets/') || path.includes('\\') || path.split('/').includes('..')) {
      throw new Error(`${label}.path 必须位于 ./assets/ 内`);
    }
    if (paths.has(path)) throw new Error(`资源路径重复：${path}`);
    paths.add(path);
    const mediaType = stringValue(object.mediaType, `${label}.mediaType`);
    if (!/^[\w.+-]+\/[\w.+-]+$/.test(mediaType)) throw new Error(`${label}.mediaType 格式无效`);
    if (object.encoding !== 'utf8' && object.encoding !== 'base64') {
      throw new Error(`${label}.encoding 必须是 utf8 或 base64`);
    }
    const content = stringValue(object.content, `${label}.content`);
    if (
      object.encoding === 'base64' &&
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content)
    ) {
      throw new Error(`${label}.content 不是有效的 base64`);
    }
    return { path, mediaType, encoding: object.encoding, content };
  });
}

function pluginSelection(value: unknown): DynamicPluginSelection {
  const object = objectValue(value, 'plugin');
  switch (object.type) {
    case 'new':
      return { type: 'new', prefix: stringValue(object.prefix, 'plugin.prefix') };
    case 'existing':
      return { type: 'existing', pluginId: stringValue(object.pluginId, 'plugin.pluginId') };
    default:
      throw new Error('plugin.type 必须是 new 或 existing');
  }
}

function runMode(value: unknown): DynamicPluginRunMode {
  if (value === 'run' || value === 'update') return value;
  throw new Error('mode 必须是 run 或 update');
}

function pluginCode(value: unknown): DynamicPluginCode {
  const object = objectValue(value, 'code');
  const client =
    typeof object.client === 'string' ? stringValue(object.client, 'code.client') : null;
  if ('host' in object) throw new Error('插件不接受 Host 入口；Agent 工具使用 MCP');
  if (client) return { type: 'client', client };
  throw new Error('code 必须包含界面入口 client');
}

function success(value: unknown): AppServerClientToolCallResponse {
  return {
    success: true,
    contentItems: [{ type: 'inputText', text: JSON.stringify(value) }],
  };
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error !== 'object' || error === null) return String(error);
  return JSON.stringify(error);
}

function failure(error: unknown): AppServerClientToolCallResponse {
  return {
    success: false,
    contentItems: [
      {
        type: 'inputText',
        text: errorText(error),
      },
    ],
  };
}

function guarded(
  handler: (
    params: AppServerClientToolCallParams,
  ) => Promise<AppServerClientToolCallResponse> | AppServerClientToolCallResponse,
): ClientToolRegistration['handle'] {
  return async (params) => {
    try {
      return await handler(params);
    } catch (error) {
      return failure(error);
    }
  };
}

const localizedTextSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    en: { type: 'string', minLength: 1 },
    zh: { type: 'string', minLength: 1 },
  },
  required: ['en', 'zh'],
};

const assetSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    path: { type: 'string', pattern: '^\\./assets/' },
    mediaType: { type: 'string', pattern: '^[\\w.+-]+/[\\w.+-]+$' },
    encoding: { type: 'string', enum: ['utf8', 'base64'] },
    content: { type: 'string', minLength: 1 },
  },
  required: ['path', 'mediaType', 'encoding', 'content'],
};

export type DynamicPluginToolDependencies = Readonly<{
  registry: DynamicPluginRegistry;
  runner: DynamicClientPluginRunner;
  approval: DynamicPluginApprovalProvider;
  validateSource: (source: string) => void;
  waitUntilRegistryReady: () => Promise<void>;
}>;

export function createDynamicPluginToolRegistrations({
  registry,
  runner,
  approval,
  validateSource,
  waitUntilRegistryReady,
}: DynamicPluginToolDependencies): ClientToolRegistration[] {
  const hosted = (handler: Parameters<typeof guarded>[0]): ClientToolRegistration['handle'] =>
    guarded(async (params) => {
      await waitUntilRegistryReady();
      return handler(params);
    });
  const registrations = [
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'inspect_api',
        description:
          'Call this before defining an application plugin. Returns the interface contract, live UI Slots, theme Tokens and the separate sandbox HTML contract for interactive answer content.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {},
        },
        deferLoading: false,
      },
      handle: hosted(() =>
        success({
          runtime: 'infinity dynamic plugin',
          scope:
            'Plugins extend the application, not individual messages. UI Slots mount into the app, never into conversation tool records. Use the separate conversationContent contract for charts, calculators and small interactive cards in an answer.',
          installedPackages: {
            workflow:
              'To keep an extension independently of its creating chat, export_package, save the returned JSON bundle to a .json file, and let the user install it using + in Settings > Plugins > App plugins. Installed and bundled application plugins share one manager; the user reviews external code before install or update. import_package only creates a thread-owned dynamic definition; it is not application installation.',
            identity:
              'Formal installation preserves manifest.name and manifest.version. Updates require a different non-empty manifest.version and must target the same manifest.name. Reusing an installed version is rejected.',
            scope:
              'Installed UI extends the application. The package and enabled/disabled state persist locally and restore on startup. Agent tools use the separate MCP integration.',
          },
          conversationContent: {
            runtime: 'isolated sandbox HTML',
            workflow:
              'Write a self-contained UTF-8 HTML file on the local app host, then emit the marker as its own paragraph in the answer, outside code fences. No app_plugin.define, run or plugin approval is needed.',
            markerExample:
              'visualize{"path":"/absolute/path/card.html","title":"Interactive card"}',
            source: {
              type: 'localFile',
              maxBytes: HTML_PREVIEW_MAX_BYTES,
              extensions: ['.html', '.htm'],
              remoteFiles: false,
            },
            restrictions:
              'Scripts can interact inside their own frame. No app Host bridge, parent DOM, native APIs or network access. Inline scripts/styles and embedded data/blob assets only. Do not use this for side panels or persistent application extensions.',
          },
          language: 'plain JavaScript function body',
          moduleContract:
            'Return an object with apply(ctx). Do not use import, require, TypeScript or JSX.',
          lifecycle:
            'Return apply(ctx). Register UI with ctx.uiSlots.register(ctx, registration), themes with ctx.theme.registerTheme(ctx, theme) and new tokens with ctx.theme.registerToken(ctx, token). A theme is { id, name: { en, zh }, tokens: { light?, dark? }, autoEnable? }; tokens maps any registered token from themeTokens to a value, and may cover only some tokens or only one scheme. The user enables and orders themes in Settings; autoEnable adds the theme to the top of the user theme list the first time it is registered. Contributions are removed when the plugin stops.',
          api: {
            pluginId: 'api.pluginId',
            packageId: 'api.packageId',
            slots: 'api.UiSlot',
            uiSlots: 'ctx.uiSlots',
            theme: 'ctx.theme',
            assetUrl: 'api.assets.url("./assets/file.ext")',
          },
          capabilities: APP_PLUGIN_CAPABILITIES,
          slots: UI_SLOT_DEFINITIONS,
          themeTokens: runner.theme.inspectTokens(),
          clientExample:
            'return { apply(ctx) { ctx.uiSlots.register(ctx, { name: api.UiSlot.ShellBackground, id: api.pluginId + ".background", renderer: { mount(container) { const layer = document.createElement("div"); layer.style.cssText = "position:absolute;inset:0;background:linear-gradient(135deg,#dbeafe,#bfdbfe)"; container.append(layer); return () => layer.remove(); } } }); } };',
          backgroundExample:
            'return { apply(ctx) { ctx.uiSlots.register(ctx, { name: api.UiSlot.ShellBackground, id: api.pluginId + ".background", renderer: { mount(container) { const element = document.createElement("div"); element.style.cssText = "position:absolute;inset:0;background:center/cover no-repeat url(" + JSON.stringify(api.assets.url("./assets/background.webp")) + ")"; container.append(element); return () => element.remove(); } } }); } };',
          themeExample:
            'return { apply(ctx) { ctx.theme.registerTheme(ctx, { id: api.pluginId + ".violet", name: { en: "Violet", zh: "紫罗兰" }, tokens: { light: { "--color-accent": "#7c3aed", "--color-code-keyword": "#7c3aed" }, dark: { "--color-accent": "#a78bfa", "--color-code-keyword": "#c4b5fd" } }, autoEnable: true }); } };',
          hostExample:
            'return { apply(ctx) { api.tools.register(ctx, { namespace: "pet", namespaceDescription: "Pet controls.", name: "feed", description: "Feed the pet.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, handle() { return { fed: true }; } }); } };',
          workflow: [
            'inspect_api',
            'define',
            'run',
            'export_package for sharing',
            'import_package on another client',
            'stop or undefine',
          ],
        }),
      ),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'define',
        description:
          'Define one immutable interface extension after inspect_api. Not for interactive answer cards: use sandbox HTML for those. This validates syntax and stores source without running it.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            plugin: {
              oneOf: [
                {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    type: { type: 'string', enum: ['new'] },
                    prefix: { type: 'string', pattern: '^[a-z][a-z0-9-]{2,15}$' },
                  },
                  required: ['type', 'prefix'],
                },
                {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    type: { type: 'string', enum: ['existing'] },
                    pluginId: { type: 'string', minLength: 1 },
                  },
                  required: ['type', 'pluginId'],
                },
              ],
            },
            name: localizedTextSchema,
            purpose: localizedTextSchema,
            appearance: {
              type: 'object',
              additionalProperties: false,
              properties: {
                type: { type: 'string', enum: ['emoji'] },
                value: { type: 'string', minLength: 1 },
              },
              required: ['type', 'value'],
            },
            capabilities: {
              type: 'array',
              uniqueItems: true,
              items: { type: 'string', enum: [...APP_PLUGIN_CAPABILITIES] },
            },
            code: {
              type: 'object',
              additionalProperties: false,
              properties: {
                client: { type: 'string', minLength: 1 },
              },
              required: ['client'],
            },
            assets: { type: 'array', items: assetSchema },
          },
          required: ['plugin', 'name', 'purpose', 'appearance', 'capabilities', 'code'],
        },
        deferLoading: false,
      },
      handle: hosted(async (params) => {
        const args = objectValue(params.arguments, 'arguments');
        const code = pluginCode(args.code);
        validateSource(code.client);
        const pkg = registry.define({
          ownerThreadId: params.threadId,
          plugin: pluginSelection(args.plugin),
          name: localizedText(args.name, 'name'),
          purpose: localizedText(args.purpose, 'purpose'),
          appearance: appearance(args.appearance),
          capabilities: parseAppPluginCapabilities(args.capabilities),
          code,
          assets: assets(args.assets),
        });
        await registry.flush();
        return success({
          type: 'defined',
          pluginId: pkg.pluginId,
          packageId: pkg.packageId,
          running: false,
          next: 'Call app_plugin/run with these exact IDs.',
        });
      }),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'export_package',
        description:
          'Export one immutable Package as a portable JSON bundle containing an Agent Plugins 1.0 manifest, Client entry and embedded assets.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            pluginId: { type: 'string', minLength: 1 },
            packageId: { type: 'string', minLength: 1 },
          },
          required: ['pluginId', 'packageId'],
        },
        deferLoading: false,
      },
      handle: hosted(async (params) => {
        const args = objectValue(params.arguments, 'arguments');
        const pluginId = stringValue(args.pluginId, 'pluginId');
        const packageId = stringValue(args.packageId, 'packageId');
        const pkg = registry.getOwnedPackage(params.threadId, pluginId, packageId);
        return success({
          type: 'exported',
          fileName: `${pluginId}.infinity-plugin.json`,
          bundle: stringifyDynamicClientPluginBundle(pkg),
        });
      }),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'import_package',
        description:
          'Import a portable dynamic Client plugin bundle into this thread without executing it. The imported Package still requires run approval.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            prefix: { type: 'string', pattern: '^[a-z][a-z0-9-]{2,15}$' },
            bundle: { type: 'string', minLength: 1 },
          },
          required: ['prefix', 'bundle'],
        },
        deferLoading: false,
      },
      handle: hosted(async (params) => {
        const args = objectValue(params.arguments, 'arguments');
        const portable = parseDynamicClientPluginBundleJson(stringValue(args.bundle, 'bundle'));
        validateSource(portable.code.client);
        const pkg = registry.define({
          ownerThreadId: params.threadId,
          plugin: { type: 'new', prefix: stringValue(args.prefix, 'prefix') },
          name: portable.name,
          purpose: portable.purpose,
          appearance: portable.appearance,
          capabilities: portable.capabilities,
          code: portable.code,
          assets: portable.assets,
        });
        await registry.flush();
        return success({
          type: 'imported',
          pluginId: pkg.pluginId,
          packageId: pkg.packageId,
          running: false,
          next: 'Call app_plugin/run after reviewing the imported source and assets.',
        });
      }),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'inspect',
        description:
          'Inspect dynamic plugins owned by this thread. Omit pluginId to list summaries; include it for package IDs and current lifecycle state.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: { pluginId: { type: 'string', minLength: 1 } },
        },
        deferLoading: false,
      },
      handle: hosted((params) => {
        const args = objectValue(params.arguments, 'arguments');
        return success(
          typeof args.pluginId === 'string'
            ? registry.getOwned(params.threadId, args.pluginId)
            : registry.listOwned(params.threadId),
        );
      }),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'run',
        description:
          'Request user approval and activate one exact Package. Use run for first activation, restart or rollback; use update only to switch from a current Package.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            pluginId: { type: 'string', minLength: 1 },
            packageId: { type: 'string', minLength: 1 },
            mode: { type: 'string', enum: ['run', 'update'] },
          },
          required: ['pluginId', 'packageId', 'mode'],
        },
        deferLoading: false,
      },
      handle: hosted(async (params) => {
        const args = objectValue(params.arguments, 'arguments');
        const pluginId = stringValue(args.pluginId, 'pluginId');
        const packageId = stringValue(args.packageId, 'packageId');
        const mode = runMode(args.mode);
        const pkg: DynamicClientPackage = registry.getOwnedPackage(
          params.threadId,
          pluginId,
          packageId,
        );
        registry.markAwaitingApproval(params.threadId, pluginId, packageId);
        await registry.flush();
        let decision: DynamicPluginApprovalDecision;
        try {
          decision = await approval.request({
            threadId: params.threadId,
            pluginId,
            packageId,
            name: pkg.name,
            purpose: pkg.purpose,
            capabilities: pkg.capabilities,
            code: pkg.code,
            assets: pkg.assets.map(({ path, mediaType, encoding }) => ({
              path,
              mediaType,
              encoding,
            })),
          });
        } catch (error) {
          registry.cancelAwaitingApproval(params.threadId, pluginId, packageId);
          await registry.flush();
          throw error;
        }
        if (decision === 'decline') {
          registry.cancelAwaitingApproval(params.threadId, pluginId, packageId);
          await registry.flush();
          throw new Error('用户拒绝运行动态插件');
        }
        await runner.run(params.threadId, pluginId, packageId, mode);
        return success({ type: 'running', pluginId, packageId, name: pkg.name });
      }),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'stop',
        description:
          'Stop a running dynamic plugin and remove all of its current UI effects while retaining every immutable Package for restart or rollback.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: { pluginId: { type: 'string', minLength: 1 } },
          required: ['pluginId'],
        },
        deferLoading: false,
      },
      handle: hosted(async (params) => {
        const args = objectValue(params.arguments, 'arguments');
        const pluginId = stringValue(args.pluginId, 'pluginId');
        await runner.stop(params.threadId, pluginId);
        return success({ type: 'stopped', pluginId });
      }),
    },
    {
      namespace: APP_PLUGIN_NAMESPACE,
      spec: {
        type: 'function',
        name: 'undefine',
        description:
          'Permanently stop and remove one dynamic plugin and all of its immutable Packages from this thread.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: { pluginId: { type: 'string', minLength: 1 } },
          required: ['pluginId'],
        },
        deferLoading: false,
      },
      handle: hosted(async (params) => {
        const args = objectValue(params.arguments, 'arguments');
        const pluginId = stringValue(args.pluginId, 'pluginId');
        await runner.undefine(params.threadId, pluginId);
        return success({ type: 'undefined', pluginId });
      }),
    },
  ] satisfies Array<Omit<ClientToolRegistration, 'namespaceDescription'>>;

  return registrations.map((registration) => ({
    ...registration,
    namespaceDescription: APP_PLUGIN_NAMESPACE_DESCRIPTION,
  }));
}

export function installDynamicPluginTools(
  tools: AppUiToolRegistry,
  registrations: readonly ClientToolRegistration[],
): () => void {
  const disposers = registrations.map((registration) => tools.register(registration));
  return () => {
    for (const dispose of disposers.reverse()) dispose();
  };
}
