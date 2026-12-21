import type {
  AppServerClientToolCallParams,
  AppServerClientToolCallResponse,
  AppServerClientToolSpec,
} from '@ririv/codex-api';

export type ClientToolHandler = (
  params: AppServerClientToolCallParams,
) => Promise<AppServerClientToolCallResponse> | AppServerClientToolCallResponse;

export type ClientToolFunctionSpec = Extract<AppServerClientToolSpec, { type: 'function' }>;

type WebToolNamespace = 'app_plugin';
type WebToolNamespaceSpec = Extract<AppServerClientToolSpec, { type: 'namespace' }>;

export type ClientToolRegistration = {
  namespace: WebToolNamespace;
  namespaceDescription: string;
  spec: ClientToolFunctionSpec;
  handle: ClientToolHandler;
};

export const REGISTER_APP_UI_TOOLS = 'ext/appUiTools/register';
export const CALL_APP_UI_TOOL = 'ext/appUiTools/call';

function toolLabel(namespace: string | null, tool: string): string {
  return namespace === null ? tool : `${namespace}.${tool}`;
}

function registrationKey(namespace: string | null, name: string): string {
  return JSON.stringify([namespace, name]);
}

export class AppUiToolRegistry {
  private readonly registrations = new Map<string, ClientToolRegistration>();

  register(registration: ClientToolRegistration): () => void {
    const key = registrationKey(registration.namespace, registration.spec.name);
    if (this.registrations.has(key)) throw new Error(`客户端工具重复：${key}`);
    this.registrations.set(key, registration);
    return () => {
      if (this.registrations.get(key) === registration) this.registrations.delete(key);
    };
  }

  specs(): WebToolNamespaceSpec[] {
    const byNamespace = new Map<WebToolNamespace, WebToolNamespaceSpec>();
    for (const registration of this.registrations.values()) {
      const { namespace, namespaceDescription, spec } = registration;
      const group = byNamespace.get(namespace);
      if (!group) {
        byNamespace.set(namespace, {
          type: 'namespace', name: namespace, description: namespaceDescription, tools: [spec],
        });
      } else {
        if (group.description !== namespaceDescription) {
          throw new Error(`Web 工具命名空间描述不一致：${namespace}`);
        }
        group.tools.push(spec);
      }
    }
    return [...byNamespace.values()];
  }

  async handle(params: AppServerClientToolCallParams): Promise<AppServerClientToolCallResponse> {
    const namespace = params.namespace;
    const handler = this.registrations.get(registrationKey(namespace, params.tool))?.handle;
    if (!handler) {
      return {
        success: false,
        contentItems: [
          {
            type: 'inputText',
            text: `Dynamic tool ${toolLabel(namespace, params.tool)} is not implemented in app-ui.`,
          },
        ],
      };
    }
    return handler(params);
  }
}

export const appUiTools = new AppUiToolRegistry();

export async function handleAppUiToolCall(
  params: AppServerClientToolCallParams,
): Promise<AppServerClientToolCallResponse> {
  return appUiTools.handle(params);
}
