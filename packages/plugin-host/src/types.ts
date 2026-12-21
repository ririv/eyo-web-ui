import type {
  AgentPluginManifest,
  AgentPluginManifestParseResult,
} from '@ririv/agent-plugin-package';
import type { PluginRuntimeExtensionError } from '@ririv/app-plugin-protocol';
import type { Context } from '@deepseek-ai/cordis';

export type NodePluginPackage = Readonly<{
  name: string;
  version: string;
  rootPath: string;
  entryPath: string;
  manifest: AgentPluginManifest;
}>;

export type NodePluginPackageError =
  | Readonly<{ type: 'inaccessibleRoot'; rootPath: string; reason: string }>
  | Readonly<{ type: 'inaccessibleManifest'; manifestPath: string; reason: string }>
  | Readonly<{
      type: 'invalidManifest';
      result: Extract<AgentPluginManifestParseResult, { type: 'invalid' }>;
    }>
  | Readonly<{ type: 'missingVersion' }>
  | Readonly<{ type: 'missingRuntimeExtension' }>
  | Readonly<{ type: 'invalidRuntimeExtension'; errors: readonly PluginRuntimeExtensionError[] }>
  | Readonly<{ type: 'unsupportedRuntime'; runtime: 'appUi' }>
  | Readonly<{ type: 'inaccessibleEntry'; entryPath: string; reason: string }>
  | Readonly<{ type: 'pathOutsidePluginRoot'; path: string }>
  | Readonly<{ type: 'entryNotFile'; entryPath: string }>;

export type NodePluginPackageLoadResult =
  | Readonly<{ type: 'ready'; package: NodePluginPackage }>
  | Readonly<{ type: 'invalid'; error: NodePluginPackageError }>;

export type NodePluginActivation = Readonly<{
  apply: (context: Context) => void | Promise<void>;
}>;

export type NodePluginPackageSource<Module = unknown> = Readonly<{
  package: NodePluginPackage;
  load: () => Promise<Module>;
  adapt: (module: Module) => NodePluginActivation;
}>;

export type NodePluginModule = Readonly<{
  activate: (
    context: Context,
  ) => (() => void | Promise<void>) | Promise<() => void | Promise<void>>;
}>;

export type NodePluginRuntimeState =
  | Readonly<{ type: 'inactive' }>
  | Readonly<{ type: 'activating'; version: string }>
  | Readonly<{ type: 'active'; version: string }>
  | Readonly<{ type: 'deactivating'; version: string }>
  | Readonly<{ type: 'failed'; version: string; error: Error }>;
