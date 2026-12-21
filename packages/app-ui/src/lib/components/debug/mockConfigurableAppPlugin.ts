import type { BundledApplicationPlugin, UiIcon } from '@ririv/app-plugin-runtime';
import * as m from '$lib/paraglide/messages.js';
import type { AppPluginRequirementItem } from '$lib/plugins/appPluginList';

export const MOCK_CONFIGURABLE_PLUGIN_ID = 'mock.ui-only-configurable';

/** 仅演示详情排版，不注册服务或改变插件启用条件。 */
export function mockConfigurablePluginRequirements(): readonly AppPluginRequirementItem[] {
  return [
    { id: 'preview', label: m.plugins_service_file_preview(), providerName: m.plugins_service_file_preview() },
    { id: 'chart', label: m.mock_plugin_service_chart(), providerName: m.mock_plugin_chart_provider() },
    { id: 'search', label: m.mock_plugin_service_search(), providerName: m.mock_plugin_search_provider() },
  ];
}

const icon: UiIcon = {
  mount(host, props) {
    const text = document.createElement('span');
    text.textContent = 'UI';
    text.style.fontSize = `${Math.max(8, props.size * 0.45)}px`;
    text.style.fontWeight = '700';
    host.append(text);
    return () => text.remove();
  },
};

/** Mock 也作为普通内置包进入统一管理器，不维护另一份 UI 状态。 */
export function createMockConfigurableApplicationPlugin(): BundledApplicationPlugin {
  return {
    defaultActivation: 'enabled',
    package: {
      manifest: {
        id: MOCK_CONFIGURABLE_PLUGIN_ID,
        version: '0.0.0-mock',
        icon,
        capabilities: [],
        name: { zh: '可配置项 UI Mock', en: 'Configurable UI Mock' },
        description: {
          zh: '仅用于检查应用插件配置界面，不注册任何插件能力。',
          en: 'UI-only fixture for app plugin configuration. Registers no plugin capabilities.',
        },
        configuration: {
          fields: [
            {
              type: 'boolean',
              key: 'showLabels',
              label: { zh: '显示文字标签', en: 'Show text labels' },
              description: {
                zh: '用于检查默认开启的配置项。',
                en: 'Exercises an enabled-by-default field.',
              },
              defaultValue: true,
            },
            {
              type: 'boolean',
              key: 'highlightActiveRows',
              label: { zh: '突出活动行', en: 'Highlight active rows' },
              description: {
                zh: '用于检查默认关闭的配置项。',
                en: 'Exercises a disabled-by-default field.',
              },
              defaultValue: false,
            },
            {
              type: 'boolean',
              key: 'confirmActions',
              label: { zh: '操作前确认', en: 'Confirm before actions' },
              description: {
                zh: '用于检查多个配置项的排版与交互。',
                en: 'Exercises layout and interaction with multiple fields.',
              },
              defaultValue: true,
            },
          ],
        },
      },
      async load() {
        return { apply() {} };
      },
    },
  };
}
