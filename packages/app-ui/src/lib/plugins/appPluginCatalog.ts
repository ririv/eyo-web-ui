import {
  defineAppPluginPackage,
  createModuleApplicationPlugin,
  AppPluginServiceKey,
  type AppPluginPackageSource,
  type AppPluginServiceProviders,
} from '@ririv/app-plugin-runtime';
import { filePreviewPluginManifest } from '@ririv/plugin-file-preview/manifest';
import { imagePreviewManifest } from '@ririv/plugin-image-preview/manifest';
import { betterOfficePreviewManifest } from '@ririv/plugin-file-preview/betteroffice-manifest';
import { colorfulEventsPluginManifest } from '@ririv/plugin-colorful-events/manifest';
import { colorfulTaskPillsPluginManifest } from '@ririv/plugin-colorful-task-pills/manifest';
import { backgroundImagePluginManifest } from '@ririv/plugin-background-image/manifest';

export const appPluginServiceProviders = {
  [AppPluginServiceKey.FilePreview]: filePreviewPluginManifest.id,
  [AppPluginServiceKey.ImagePreview]: imagePreviewManifest.id,
  [AppPluginServiceKey.Office]: betterOfficePreviewManifest.id,
  [AppPluginServiceKey.Word]: betterOfficePreviewManifest.id,
  [AppPluginServiceKey.Excel]: betterOfficePreviewManifest.id,
  [AppPluginServiceKey.PowerPoint]: betterOfficePreviewManifest.id,
} satisfies AppPluginServiceProviders;

function defineCatalogEntry<Module>(
  enabledByDefault: boolean,
  source: AppPluginPackageSource<Module>,
) {
  return Object.freeze({
    defaultActivation: enabledByDefault ? ('enabled' as const) : ('disabled' as const),
    package: createModuleApplicationPlugin(source),
  });
}

export const appPluginCatalog = [
  defineCatalogEntry(
    true,
    defineAppPluginPackage({
      type: 'package',
      manifest: imagePreviewManifest,
      load: () => import('@ririv/plugin-image-preview'),
      adapt: (module) => ({ apply: module.imagePreviewPlugin.apply }),
    }),
  ),
  defineCatalogEntry(
    true,
    defineAppPluginPackage({
      type: 'package',
      manifest: filePreviewPluginManifest,
      load: () => import('@ririv/plugin-file-preview'),
      adapt: (module) => ({ apply: module.filePreviewPlugin.apply }),
    }),
  ),
  defineCatalogEntry(
    true,
    defineAppPluginPackage({
      type: 'package',
      manifest: betterOfficePreviewManifest,
      load: () => import('@ririv/plugin-file-preview/betteroffice'),
      adapt: (module) => ({ apply: module.betterOfficePreviewPlugin.apply }),
    }),
  ),
  defineCatalogEntry(
    false,
    defineAppPluginPackage({
      type: 'package',
      manifest: backgroundImagePluginManifest,
      load: () => import('@ririv/plugin-background-image'),
      adapt: (module) => ({
        apply: (...args: Parameters<typeof module.backgroundImagePlugin.apply>) =>
          module.backgroundImagePlugin.apply(...args),
      }),
    }),
  ),
  defineCatalogEntry(
    // 彩色事件是可选视觉插件，不属于默认 App Theme。
    false,
    defineAppPluginPackage({
      type: 'package',
      manifest: colorfulEventsPluginManifest,
      load: () => import('@ririv/plugin-colorful-events'),
      adapt: (module) => ({
        apply: (...args: Parameters<typeof module.colorfulEventsPlugin.apply>) =>
          module.colorfulEventsPlugin.apply(...args),
      }),
    }),
  ),
  defineCatalogEntry(
    true,
    defineAppPluginPackage({
      type: 'package',
      manifest: colorfulTaskPillsPluginManifest,
      load: () => import('@ririv/plugin-colorful-task-pills'),
      adapt: (module) => ({ apply: module.colorfulTaskPillsPlugin.apply }),
    }),
  ),
] as const;
