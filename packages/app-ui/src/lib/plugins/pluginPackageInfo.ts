export type PluginPackageInfo = Readonly<{
  name: string;
  source: 'builtIn' | 'installed';
  description?: string;
  version?: string;
  author?: string;
  license?: string;
}>;
