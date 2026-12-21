export const BuildFeature = {
  AnthropicMessages: 'anthropic-messages',
  ApplicationPlugins: 'app-plugins',
  ChatGptLogin: 'chatgpt-login',
  ComposerPet: 'composer-pet',
  Dictionary: 'dictionary',
  PluginMarketplace: 'plugin-marketplace',
  RemoteCodexSsh: 'remote-codex',
  Vnc: 'vnc',
} as const;

export type BuildFeature = (typeof BuildFeature)[keyof typeof BuildFeature];
export type EnabledFeatures = readonly BuildFeature[];

export const EXPERIMENTAL_FEATURES = [
  BuildFeature.AnthropicMessages,
  BuildFeature.ApplicationPlugins,
  BuildFeature.ChatGptLogin,
  BuildFeature.Dictionary,
  BuildFeature.RemoteCodexSsh,
] as const satisfies EnabledFeatures;

export const ALL_BUILD_FEATURES: EnabledFeatures = Object.values(BuildFeature);
const DEV_FEATURES: EnabledFeatures = [...EXPERIMENTAL_FEATURES, BuildFeature.Vnc];

/** Development defaults plus explicitly requested features. */
export function resolveDevBuildFeatures(input: string | undefined): EnabledFeatures {
  return [...new Set([...DEV_FEATURES, ...resolveBuildFeatures(input)])];
}

const FEATURE_GROUPS = new Map<string, EnabledFeatures>([
  ['experimental', EXPERIMENTAL_FEATURES],
]);

/** Resolve independent features and feature groups before bundling. */
export function resolveBuildFeatures(input: string | undefined): EnabledFeatures {
  if (!input?.trim()) return [];

  const enabled = new Set<BuildFeature>();
  for (const raw of input.split(',')) {
    const name = raw.trim();
    const group = FEATURE_GROUPS.get(name);
    if (group) {
      for (const feature of group) enabled.add(feature);
      continue;
    }
    const feature = ALL_BUILD_FEATURES.find((candidate) => candidate === name);
    if (!feature) {
      throw new Error(
        `EYO_BUILD_FEATURES 包含未知功能或功能组：${JSON.stringify(name)}。可选：${[...ALL_BUILD_FEATURES, ...FEATURE_GROUPS.keys()].join(', ')}。`,
      );
    }
    enabled.add(feature);
  }
  return [...enabled];
}
