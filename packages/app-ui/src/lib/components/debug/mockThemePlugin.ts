import {
  AppPluginCapability,
  type AppPluginDefinition,
  type BundledApplicationPlugin,
  type UiIcon,
} from '@ririv/app-plugin-runtime';

export const MOCK_THEME_PLUGIN_ID = 'mock.theme-pack';

const icon: UiIcon = {
  mount(host, props) {
    const node = document.createElement('span');
    node.textContent = '🎨';
    node.style.fontSize = `${Math.max(10, props.size * 0.6)}px`;
    host.append(node);
    return () => node.remove();
  },
};

/**
 * 作为普通内置包出现在扩展列表里。一个插件提供两个主题：「北欧」改整套配色并首次自动启用，
 * 「暖纸」只改背景与正文，用于观察叠层覆盖。
 */
export function createMockThemeApplicationPlugin(): BundledApplicationPlugin {
  return {
    defaultActivation: 'enabled',
    package: {
      manifest: {
        id: MOCK_THEME_PLUGIN_ID,
        version: '0.0.0-mock',
        icon,
        capabilities: [AppPluginCapability.Theme],
        name: { zh: 'Mock 主题包', en: 'Mock theme pack' },
        description: { zh: '提供「北欧」和「暖纸」两个演示主题。', en: 'Provides two demo themes: Nord and Warm paper.' },
      },
      async load() {
        return { apply };
      },
    },
  };
}

const apply: AppPluginDefinition['apply'] = (ctx) => {
  ctx.theme.registerTheme(ctx, {
    id: `${MOCK_THEME_PLUGIN_ID}.nord`,
    name: { en: 'Nord', zh: '北欧' },
    tokens: {
      light: {
        '--color-bg-primary': '#eceff4',
        '--color-bg-secondary': '#e5e9f0',
        '--color-bg-tertiary': '#d8dee9',
        '--color-border-primary': '#d8dee9',
        '--color-surface-base': '#f4f6fa',
        '--color-surface-muted': '#e5e9f0',
        '--color-text-primary': '#2e3440',
        '--color-text-secondary': '#4c566a',
        '--color-text-tertiary': '#7b88a1',
        '--color-settings-group-background': 'rgb(229 233 240 / var(--settings-group-background-opacity))',
        '--color-user-message-background': 'rgb(216 222 233 / var(--surface-translucent-opacity))',
      },
      dark: {
        '--color-bg-primary': '#2e3440',
        '--color-bg-secondary': '#3b4252',
        '--color-bg-tertiary': '#434c5e',
        '--color-border-primary': '#4c566a',
        '--color-surface-base': '#3b4252',
        '--color-surface-muted': '#434c5e',
        '--color-text-primary': '#eceff4',
        '--color-text-secondary': '#d8dee9',
        '--color-text-tertiary': '#a3acbd',
        '--color-settings-group-background': 'rgb(59 66 82 / var(--settings-group-background-opacity))',
        '--color-user-message-background': 'rgb(67 76 94 / var(--surface-translucent-opacity))',
      },
    },
    autoEnable: true,
  });
  ctx.theme.registerTheme(ctx, {
    id: `${MOCK_THEME_PLUGIN_ID}.paper`,
    name: { en: 'Warm paper', zh: '暖纸' },
    tokens: {
      light: {
        '--color-bg-primary': '#fbf6ec',
        '--color-bg-secondary': '#f3ecdd',
        '--color-text-primary': '#3b3024',
        '--color-settings-group-background': 'rgb(243 236 221 / var(--settings-group-background-opacity))',
        '--color-user-message-background': 'rgb(238 227 206 / var(--surface-translucent-opacity))',
      },
      dark: {
        '--color-bg-primary': '#231e17',
        '--color-bg-secondary': '#2c261d',
        '--color-text-primary': '#f1e7d6',
        '--color-settings-group-background': 'rgb(54 46 36 / var(--settings-group-background-opacity))',
        '--color-user-message-background': 'rgb(62 53 41 / var(--surface-translucent-opacity))',
      },
    },
  });
};
