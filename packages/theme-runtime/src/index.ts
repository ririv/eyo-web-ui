import { notifyListeners } from './notify';

export type ThemeScheme = 'light' | 'dark';

/** 用户的明暗偏好；与主题无关，主题只提供各模式下的 token。 */
export type ThemeSchemePreference = 'system' | ThemeScheme;

export type ThemeTokenValueType = 'color' | 'shadow' | 'css';

export type ThemeTokenName = `--${string}`;

export type ThemeTokenModes = Readonly<{
  light: string;
  dark: string;
}>;

export type ThemeTokenDefinition = Readonly<{
  variable: ThemeTokenName;
  description: string;
  valueType: ThemeTokenValueType;
  defaults: ThemeTokenModes;
}>;

export type ThemeTokenValues = Readonly<Record<ThemeTokenName, string>>;

/**
 * 主题只是一组 token 值，可以只写一部分，也可以只写一种模式。
 * 例如只写 dark 的主题在浅色模式下不起作用。
 */
export type ThemeDefinition = Readonly<{
  id: string;
  name: Readonly<{ en: string; zh: string }>;
  tokens: Readonly<{ light?: ThemeTokenValues; dark?: ThemeTokenValues }>;
  /** 第一次注册时自动加入用户的主题列表顶部；是否已加入过由应用持久化记录。 */
  autoEnable?: boolean;
}>;

export type ThemeTokenOverrides = Readonly<Record<ThemeTokenName, ThemeTokenModes>>;
export type ThemeTokenLayer = 'effective' | 'before-preference';

export type ThemeTokenInspection = Readonly<{
  variable: ThemeTokenName;
  description: string;
  valueType: ThemeTokenValueType;
}>;

export type ThemeSnapshot = Readonly<{
  schemePreference: ThemeSchemePreference;
  scheme: ThemeScheme;
  /** 用户选择的主题列表，从下往上叠加；可能包含当前未注册的主题。 */
  themeIds: readonly string[];
  /** themeIds 中已注册的主题，顺序相同。 */
  activeThemes: readonly ThemeDefinition[];
  /** 仅明暗变化时复用同一对象，投影端无需重新比较变量。 */
  tokensByScheme: Readonly<Record<ThemeScheme, ThemeTokenValues>>;
  tokens: ThemeTokenValues;
  revision: number;
}>;

export interface ThemeSchemeSource {
  getScheme(): ThemeScheme;
  subscribe(listener: () => void): () => void;
}

/** 可持久化的用户偏好覆盖层，叠在所有主题之上。 */
export interface ThemeTokenOverrideSource {
  getTokens(): ThemeTokenOverrides;
  subscribe(listener: () => void): () => void;
}

export type ThemeRuntimeOptions = Readonly<{
  tokens?: readonly ThemeTokenDefinition[];
  themes?: readonly ThemeDefinition[];
  systemSchemeSource?: ThemeSchemeSource;
  preferredTokenSource?: ThemeTokenOverrideSource;
  schemePreference?: ThemeSchemePreference;
  themeIds?: readonly string[];
}>;

/** 主题运行时的稳定能力面；实现方式不暴露给插件。 */
export interface ThemeRuntime {
  getSnapshot(): ThemeSnapshot;
  /** 计算当前主题列表在指定模式下的 token，不改变运行时状态。 */
  resolveTokens(scheme: ThemeScheme, tokenLayer?: ThemeTokenLayer): ThemeTokenValues;
  subscribe(listener: (snapshot: ThemeSnapshot) => void): () => void;
  setSchemePreference(preference: ThemeSchemePreference): void;
  setThemeIds(themeIds: readonly string[]): void;
  registerToken(definition: ThemeTokenDefinition): () => void;
  registerTheme(definition: ThemeDefinition): () => void;
  inspectTokens(): ThemeTokenInspection[];
  listThemes(): ThemeDefinition[];
  dispose(): void;
}

/** 创建主题状态和注册表；运行时不直接操作 DOM。 */
export function createThemeRuntime(options: ThemeRuntimeOptions = {}): ThemeRuntime {
  const systemSchemeSource = options.systemSchemeSource ?? browserSystemSchemeSource();
  const tokenDefinitions = new Map<string, ThemeTokenDefinition>();
  const themes = new Map<string, ThemeDefinition>();
  const listeners = new Set<(snapshot: ThemeSnapshot) => void>();
  let schemePreference = parseSchemePreference(options.schemePreference ?? 'system');
  let themeIds = normalizeThemeIds(options.themeIds ?? []);
  let revision = 0;

  const addToken = (definition: ThemeTokenDefinition): void => {
    validateTokenDefinition(definition);
    if (tokenDefinitions.has(definition.variable)) {
      throw new Error(`主题 CSS 变量重复：${definition.variable}`);
    }
    tokenDefinitions.set(definition.variable, definition);
  };

  const addTheme = (definition: ThemeDefinition): void => {
    validateThemeDefinition(definition, tokenDefinitions);
    if (themes.has(definition.id)) throw new Error(`主题重复：${definition.id}`);
    themes.set(definition.id, definition);
  };

  for (const definition of options.tokens ?? []) addToken(definition);
  for (const definition of options.themes ?? []) addTheme(definition);
  const preferredTokenSource = options.preferredTokenSource;
  const readPreferredTokens = () =>
    validateOverrides(preferredTokenSource?.getTokens() ?? {}, tokenDefinitions);
  let preferredTokens = readPreferredTokens();

  const currentScheme = (): ThemeScheme =>
    schemePreference === 'system' ? systemSchemeSource.getScheme() : schemePreference;

  const activeThemes = (): ThemeDefinition[] =>
    themeIds.flatMap((id) => {
      const theme = themes.get(id);
      return theme ? [theme] : [];
    });

  const resolveLayers = (active: readonly ThemeDefinition[], scheme: ThemeScheme) => {
    const tokens: Record<ThemeTokenName, string> = {};
    for (const definition of tokenDefinitions.values()) {
      tokens[definition.variable] = definition.defaults[scheme];
    }
    // 变量可随插件撤销；仍引用它的主题和偏好保留原样，但结果只输出已注册变量。
    const assign = (name: string, value: string): void => {
      if (tokenDefinitions.has(name)) tokens[name as ThemeTokenName] = value;
    };
    for (const theme of active) {
      for (const [name, value] of Object.entries(theme.tokens[scheme] ?? {})) assign(name, value);
    }
    const base = Object.freeze(tokens);
    if (Object.keys(preferredTokens).length === 0) return { base, effective: base };
    const effective = { ...base };
    for (const [name, modes] of Object.entries(preferredTokens)) {
      if (tokenDefinitions.has(name)) effective[name as ThemeTokenName] = modes[scheme];
    }
    return { base, effective: Object.freeze(effective) };
  };

  const resolveStack = () => {
    const active = Object.freeze(activeThemes());
    const light = resolveLayers(active, 'light');
    const dark = resolveLayers(active, 'dark');
    return {
      active,
      base: { light: light.base, dark: dark.base },
      effective: Object.freeze({ light: light.effective, dark: dark.effective }),
    };
  };
  let stack = resolveStack();

  const buildSnapshot = (): ThemeSnapshot => {
    const scheme = currentScheme();
    return Object.freeze({
      schemePreference,
      scheme,
      themeIds,
      activeThemes: stack.active,
      tokensByScheme: stack.effective,
      tokens: stack.effective[scheme],
      revision,
    });
  };

  let snapshot = buildSnapshot();

  const publish = (change: 'scheme' | 'stack'): void => {
    if (change === 'stack') stack = resolveStack();
    revision += 1;
    snapshot = buildSnapshot();
    notifyListeners(listeners, snapshot);
  };

  const runtime: ThemeRuntime = {
    getSnapshot: () => snapshot,
    resolveTokens: (scheme, layer) =>
      layer === 'before-preference' ? stack.base[scheme] : stack.effective[scheme],
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setSchemePreference(preference) {
      const next = parseSchemePreference(preference);
      if (next === schemePreference) return;
      schemePreference = next;
      publish('scheme');
    },
    setThemeIds(nextThemeIds) {
      const next = normalizeThemeIds(nextThemeIds);
      if (next.length === themeIds.length && next.every((id, index) => id === themeIds[index])) return;
      themeIds = next;
      publish('stack');
    },
    registerToken(definition) {
      addToken(definition);
      publish('stack');
      return () => {
        if (tokenDefinitions.get(definition.variable) !== definition) return;
        tokenDefinitions.delete(definition.variable);
        publish('stack');
      };
    },
    registerTheme(definition) {
      addTheme(definition);
      publish('stack');
      return () => {
        if (themes.get(definition.id) !== definition) return;
        // 主题列表保持不变：插件再次注册同一主题时自动恢复生效。
        themes.delete(definition.id);
        publish('stack');
      };
    },
    inspectTokens: () =>
      [...tokenDefinitions.values()]
        .map((definition) =>
          Object.freeze({
            variable: definition.variable,
            description: definition.description,
            valueType: definition.valueType,
          }),
        )
        .sort((left, right) => left.variable.localeCompare(right.variable)),
    listThemes: () => [...themes.values()],
    dispose() {
      unsubscribeSystemScheme();
      unsubscribePreferredTokens?.();
      listeners.clear();
    },
  };

  // 固定明暗时系统变化不影响结果，但仍发布一次，保持订阅逻辑简单。
  const unsubscribeSystemScheme = systemSchemeSource.subscribe(() => publish('scheme'));
  const unsubscribePreferredTokens = preferredTokenSource?.subscribe(() => {
    preferredTokens = readPreferredTokens();
    publish('stack');
  });

  return runtime;
}

export function parseSchemePreference(value: unknown): ThemeSchemePreference {
  if (value === 'system' || value === 'light' || value === 'dark') return value;
  throw new Error(`明暗偏好无效：${String(value)}`);
}

export function normalizeThemeIds(value: unknown): readonly string[] {
  if (!Array.isArray(value)) throw new Error('主题列表必须是数组');
  const seen = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string' || id.length === 0) throw new Error('主题列表包含无效 ID');
    if (seen.has(id)) throw new Error(`主题列表重复：${id}`);
    seen.add(id);
  }
  return Object.freeze([...seen]);
}

function validateTokenDefinition(definition: ThemeTokenDefinition): void {
  if (!definition.variable.startsWith('--')) throw new Error('主题 CSS 变量定义无效');
  if (!definition.description) throw new Error(`主题 CSS 变量缺少说明：${definition.variable}`);
  if (!isTokenModes(definition.defaults))
    throw new Error(`主题 CSS 变量默认值无效：${definition.variable}`);
}

function validateThemeDefinition(
  definition: ThemeDefinition,
  tokens: ReadonlyMap<string, ThemeTokenDefinition>,
): void {
  if (!definition.id || !definition.name?.en || !definition.name?.zh) throw new Error('主题定义无效');
  const { light, dark } = definition.tokens ?? {};
  if (!light && !dark) throw new Error(`主题至少要提供 light 或 dark：${definition.id}`);
  for (const tokenSet of [light, dark]) {
    for (const [id, value] of Object.entries(tokenSet ?? {})) {
      if (!tokens.has(id)) throw new Error(`主题引用了未注册 Token：${id}`);
      if (typeof value !== 'string') throw new Error(`主题 Token 值无效：${id}`);
    }
  }
}

function validateOverrides(
  overrides: ThemeTokenOverrides,
  tokens: ReadonlyMap<string, ThemeTokenDefinition>,
): ThemeTokenOverrides {
  const validated: Record<ThemeTokenName, ThemeTokenModes> = {};
  for (const [id, modes] of Object.entries(overrides)) {
    if (!tokens.has(id)) throw new Error(`不能覆盖未注册主题 Token：${id}`);
    if (!isTokenModes(modes)) {
      throw new Error(`主题覆盖必须同时提供 light 和 dark：${id}`);
    }
    validated[id as ThemeTokenName] = Object.freeze({ light: modes.light, dark: modes.dark });
  }
  return Object.freeze(validated);
}

function isTokenModes(value: unknown): value is ThemeTokenModes {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { light?: unknown }).light === 'string' &&
    typeof (value as { dark?: unknown }).dark === 'string'
  );
}

function browserSystemSchemeSource(): ThemeSchemeSource {
  const media =
    typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  return {
    getScheme: () => (media?.matches === true ? 'dark' : 'light'),
    subscribe(listener) {
      if (!media) return () => {};
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    },
  };
}
