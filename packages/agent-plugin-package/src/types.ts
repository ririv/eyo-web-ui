export const AGENT_PLUGIN_MANIFEST_SCHEMA_1_0 =
  'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';

export type AgentPluginAuthor = Readonly<{
  name?: string;
  email?: string;
  url?: string;
}>;

export type AgentPluginExtensionData = Readonly<Record<string, unknown>>;

export type AgentPluginManifest = Readonly<{
  $schema: typeof AGENT_PLUGIN_MANIFEST_SCHEMA_1_0;
  name: string;
  version?: string;
  description?: string;
  author?: AgentPluginAuthor;
  homepage?: string;
  repository?: string;
  license?: string;
  keywords?: readonly string[];
  extensions?: Readonly<Record<string, AgentPluginExtensionData>>;
}>;

export type AgentPluginManifestWarning =
  | Readonly<{ type: 'unknownField'; field: string }>
  | Readonly<{ type: 'ignoredExtensions'; reason: string }>;

export type AgentPluginManifestError =
  | Readonly<{ type: 'invalidJson'; reason: string }>
  | Readonly<{ type: 'invalidRoot' }>
  | Readonly<{ type: 'unsupportedSchema'; schema: unknown }>
  | Readonly<{ type: 'invalidField'; path: string; reason: string }>;

export type AgentPluginManifestParseResult =
  | Readonly<{
      type: 'valid';
      manifest: AgentPluginManifest;
      warnings: readonly AgentPluginManifestWarning[];
    }>
  | Readonly<{
      type: 'invalid';
      errors: readonly AgentPluginManifestError[];
      warnings: readonly AgentPluginManifestWarning[];
    }>;
