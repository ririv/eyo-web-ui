import { filePreviewPluginManifest } from '@ririv/plugin-file-preview/manifest';
import { betterOfficePreviewManifest } from '@ririv/plugin-file-preview/betteroffice-manifest';
import { imagePreviewManifest } from '@ririv/plugin-image-preview/manifest';
import { dictionaryManifest } from '@ririv/plugin-dictionary/manifest';
import { BuildFeature, isFeatureEnabled, type EnabledFeatures } from '../developmentFeatures';

const releasePluginIds = new Set<string>([
  filePreviewPluginManifest.id, betterOfficePreviewManifest.id, imagePreviewManifest.id,
]);

export function isReleaseAppPlugin(id: string): boolean {
  return releasePluginIds.has(id);
}

export type AppPluginHostCapabilities = Readonly<{ localDictionary: boolean }>;

/** 平台能力先判断，开启实验功能也不能让桌面注册移动端词典。 */
export function isBuiltInAppPluginAvailable(
  id: string,
  host: AppPluginHostCapabilities,
  features?: EnabledFeatures,
): boolean {
  if (id === dictionaryManifest.id) {
    return host.localDictionary && isFeatureEnabled(BuildFeature.Dictionary, features);
  }
  return isReleaseAppPlugin(id) || isFeatureEnabled(BuildFeature.ApplicationPlugins, features);
}
