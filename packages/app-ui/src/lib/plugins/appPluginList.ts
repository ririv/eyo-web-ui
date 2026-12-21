import type {
  AppPluginRuntimeState,
  UiIcon,
  UiRenderer,
  AppPluginImageSource,
  AppPluginConfigurationValue,
  AppPluginConfigurationField,
} from '@ririv/app-plugin-runtime';
import { AppPluginCapability, AppPluginServiceKey, parseAppPluginImageSource, parseAppPluginRange } from '@ririv/app-plugin-runtime';
import { getLocale } from '$lib/paraglide/runtime.js';
import {
  plugins_required_by, plugins_service_file_preview, plugins_service_image_preview, plugins_service_office,
  plugins_service_word, plugins_service_excel, plugins_service_powerpoint,
  plugins_capability_theme, plugins_capability_ui_slots, plugins_capability_app_contributions,
} from '$lib/paraglide/messages.js';

const pluginServiceLabels = {
  [AppPluginServiceKey.FilePreview]: plugins_service_file_preview,
  [AppPluginServiceKey.ImagePreview]: plugins_service_image_preview,
  [AppPluginServiceKey.Office]: plugins_service_office,
  [AppPluginServiceKey.Word]: plugins_service_word,
  [AppPluginServiceKey.Excel]: plugins_service_excel,
  [AppPluginServiceKey.PowerPoint]: plugins_service_powerpoint,
} satisfies Record<AppPluginServiceKey, () => string>;

export const getPluginServiceLabel = (service: AppPluginServiceKey) => pluginServiceLabels[service]();

const pluginCapabilityLabels = {
  [AppPluginCapability.Theme]: plugins_capability_theme,
  [AppPluginCapability.UiSlots]: plugins_capability_ui_slots,
  [AppPluginCapability.AppContributions]: plugins_capability_app_contributions,
} satisfies Record<AppPluginCapability, () => string>;

export const getPluginCapabilityLabel = (capability: AppPluginCapability) => pluginCapabilityLabels[capability]();

export function getPluginDisabledReason(requiredBy: readonly string[] = []): string | undefined {
  if (requiredBy.length === 0) return undefined;
  const names = new Intl.ListFormat(getLocale(), { type: 'conjunction' }).format(requiredBy);
  return plugins_required_by({ names });
}

/** 返回配置事务是否成功；失败时保留旧配置及其图片资源。 */
export type ConfigureAppPlugin = (
  pluginId: string,
  key: string,
  value: AppPluginConfigurationValue,
) => Promise<boolean>;

export function createConfigurationItem(
  field: AppPluginConfigurationField,
  value: AppPluginConfigurationValue,
  locale: 'en' | 'zh',
): AppPluginConfigurationItem {
  const common = {
    key: field.key,
    label: field.label[locale],
    description: field.description[locale],
  };
  if (field.type === 'image')
    return { ...common, type: 'image', value: parseAppPluginImageSource(value) };
  if (field.type === 'range')
    return { ...field, ...common, value: parseAppPluginRange(value, field) };
  if (typeof value !== 'boolean') throw new Error(`布尔配置无效：${field.key}`);
  return { ...common, type: 'boolean', value };
}

export type AppPluginBooleanConfigurationItem = Readonly<{
  type: 'boolean';
  key: string;
  label: string;
  description: string;
  value: boolean;
}>;

export type AppPluginImageConfigurationItem = Readonly<{
  type: 'image';
  key: string;
  label: string;
  description: string;
  value: AppPluginImageSource;
}>;

export type AppPluginConfigurationItem =
  | Readonly<{
      type: 'range';
      key: string;
      label: string;
      description: string;
      min: number;
      max: number;
      step: number;
      unit: string;
      value: number;
    }>
  | AppPluginBooleanConfigurationItem
  | AppPluginImageConfigurationItem;

export type AppPluginListItem = Readonly<{
  id: string;
  version: string;
  name: string;
  description: string;
  author?: string;
  icon: UiIcon;
  capabilities: readonly AppPluginCapability[];
  providedServices: readonly string[];
  requirements?: readonly AppPluginRequirementItem[];
  requiredBy?: readonly string[];
  activation: 'enabled' | 'disabled';
  configuration: readonly AppPluginConfigurationItem[];
  settingsView?: UiRenderer;
  state: AppPluginRuntimeState;
}>;

export type AppPluginRequirementItem = Readonly<{
  id: string;
  label: string;
  providerName: string;
}>;
