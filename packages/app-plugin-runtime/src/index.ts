import { parseAppPluginCapabilities } from './types';

export { AppContributionService } from './contributions';
export { AppPluginRuntime } from './runtime';
export { UiSlotService } from './uiSlots';
export { parseAppPluginRange } from './rangeConfiguration';
export { parseAppPluginImageSource, readImageAppPluginConfiguration } from './imageConfiguration';
export { saveAppPluginImage, loadAppPluginImage, deleteAppPluginImage } from './imageAssets';
export { createAppPluginThemeRuntime, type AppPluginThemeRuntime } from './theme';
export type { ThemeDefinition, ThemeTokenValues } from '@ririv/theme-runtime';
export { evaluateDynamicClientPlugin, validateDynamicClientPlugin } from './dynamicEvaluator';
export { DynamicPluginRegistry } from './dynamicRegistry';
export {
  createApplicationPluginManager,
  type ApplicationPluginView,
  type ApplicationPluginRecord,
  type ApplicationPluginStorage,
  type ApplicationPluginSnapshot,
  type ApplicationPluginManager,
  type ApplicationPluginManagerState,
} from './applicationPlugins';
export {
  createModuleApplicationPlugin,
  applicationPluginRuntimeId,
  type ApplicationPluginPackage,
  type BundledApplicationPlugin,
} from './applicationPackage';
export { resolveApplicationPluginConfiguration } from './applicationConfiguration';
export { createIndexedDbDynamicPluginRegistryStorage, type DynamicPluginRegistryStorage } from './dynamicRegistryStorage';
export { createExecutablePluginDefinition, createEmojiPluginIcon, type ExecutableAppPluginPackage } from './executablePackage';
export { createSvgPluginIcon, type SvgPluginIconShape } from './svgPluginIcon';
export {
  createDynamicClientPluginBundle,
  parseDynamicClientPluginBundle,
  parseDynamicClientPluginBundleJson,
  stringifyDynamicClientPluginBundle,
  DYNAMIC_CLIENT_PLUGIN_BUNDLE_FORMAT,
  DYNAMIC_CLIENT_PLUGIN_BUNDLE_VERSION,
  type DynamicClientPluginBundle,
} from './dynamicBundle';
export {
  createDynamicClientPluginRunner,
  type DynamicClientPluginRunner,
  type DynamicClientPluginRunnerDependencies,
} from './dynamicRunner';
export type {
  AppContribution,
  AppPluginDefinition,
  AppPluginActivation,
  AppPluginBooleanConfigurationField,
  AppPluginRangeConfigurationField,
  AppPluginImageConfigurationField,
  AppPluginImageSource,
  AppPluginConfigurationValue,
  AppPluginConfiguration,
  AppPluginConfigurationField,
  AppPluginConfigurationSchema,
  AppPluginManifest,
  AppPluginPackageSource,
  AppPluginRuntimeState,
  AppPluginServiceProviders,
  CommandContribution,
  PreviewContribution,
  ImagePreviewContribution,
  FilePreviewRequest,
  LocalizedText,
  RightPanelContribution,
  TaskTrackAppearanceContribution,
  RightPanelViewProps,
  WorkspacePluginApi,
  WorkspacePreviewDescriptor,
  WorkspacePreviewOpenParams,
  WorkspacePreviewTarget,
  UiDispose,
  UiIcon,
  UiIconProps,
  UiRenderContext,
  UiRenderer,
  UiSlotDefinition,
  UiKeyedSlotName,
  UiListSlotName,
  UiListSlotEntry,
  UiListSlotEntryReference,
  UiListSlotMove,
  UiListSlotOrder,
  UiSlotName,
  UiSlotPropsMap,
  UiSlotRegistration,
  UiSlotTarget,
} from './types';
export type {
  DynamicClientPackage,
  DynamicClientPluginActivation,
  DynamicClientPluginApi,
  DynamicPluginCode,
  DynamicPluginPackage,
  DynamicPluginAppearance,
  DynamicPluginAsset,
  DynamicPluginDefineRequest,
  DynamicPluginRunMode,
  DynamicPluginRegistrySnapshot,
  DynamicPluginSelection,
  DynamicPluginState,
  DynamicPluginView,
  PortableDynamicClientPlugin,
} from './dynamicTypes';
export {
  APP_PLUGIN_CAPABILITIES,
  AppPluginCapability,
  AppPluginServiceKey,
  parseAppPluginCapabilities,
  UI_SLOT_DEFINITIONS,
  UiSlot,
} from './types';

export function readBooleanAppPluginConfiguration(context: import('@deepseek-ai/cordis').Context, key: string): boolean {
  const configuration = context.appPluginConfiguration;
  if (!configuration || typeof configuration[key] !== 'boolean') {
    throw new Error(`应用插件布尔配置缺失：${key}`);
  }
  return configuration[key];
}

export function defineAppPlugin<const T extends import('./types').AppPluginDefinition>(definition: T): T {
  parseAppPluginCapabilities(definition.capabilities);
  return definition;
}

export function defineAppPluginManifest<const T extends import('./types').AppPluginManifest>(manifest: T): T {
  parseAppPluginCapabilities(manifest.capabilities);
  return manifest;
}

export function defineAppPluginPackage<Module>(
  source: import('./types').AppPluginPackageSource<Module>,
): import('./types').AppPluginPackageSource<Module> {
  parseAppPluginCapabilities(source.manifest.capabilities);
  return source;
}
