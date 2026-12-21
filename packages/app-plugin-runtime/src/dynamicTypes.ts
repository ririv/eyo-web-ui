import type { AppPluginCapability, LocalizedText, UiSlot } from './types';

export type DynamicPluginSelection =
  | Readonly<{ type: 'new'; prefix: string }>
  | Readonly<{ type: 'existing'; pluginId: string }>;

export type DynamicPluginAppearance = Readonly<{
  type: 'emoji';
  value: string;
}>;

export type DynamicPluginAsset = Readonly<{
  path: string;
  mediaType: string;
  encoding: 'utf8' | 'base64';
  content: string;
}>;

export type DynamicPluginCode = Readonly<{ type: 'client'; client: string }>;

export type DynamicPluginPackage = Readonly<{
  pluginId: string;
  packageId: string;
  ownerThreadId: string;
  name: LocalizedText;
  purpose: LocalizedText;
  appearance: DynamicPluginAppearance;
  capabilities: readonly AppPluginCapability[];
  code: DynamicPluginCode;
  assets: readonly DynamicPluginAsset[];
  createdAt: number;
}>;

/** @deprecated Use DynamicPluginPackage. */
export type DynamicClientPackage = DynamicPluginPackage;

export type DynamicPluginState =
  | Readonly<{ type: 'defined'; targetPackageId: string }>
  | Readonly<{
      type: 'awaitingApproval';
      currentPackageId: string | null;
      targetPackageId: string;
    }>
  | Readonly<{
      type: 'running';
      currentPackageId: string;
      latestPackageId: string;
    }>
  | Readonly<{ type: 'stopped'; lastPackageId: string | null }>
  | Readonly<{
      type: 'failed';
      currentPackageId: string | null;
      targetPackageId: string;
      error: Error;
    }>;

export type DynamicPluginRegistrySnapshot = Readonly<{
  format: 'app.dynamic-plugin-registry';
  version: 2;
  records: readonly Readonly<{
    pluginId: string;
    ownerThreadId: string;
    name: LocalizedText;
    purpose: LocalizedText;
    appearance: DynamicPluginAppearance;
    packages: readonly DynamicPluginPackage[];
    state: DynamicPluginState;
  }>[];
}>;

export type DynamicPluginView = Readonly<{
  pluginId: string;
  ownerThreadId: string;
  name: LocalizedText;
  purpose: LocalizedText;
  appearance: DynamicPluginAppearance;
  packageIds: readonly string[];
  state: DynamicPluginState;
}>;

export type DynamicPluginDefineRequest = Readonly<{
  ownerThreadId: string;
  plugin: DynamicPluginSelection;
  name: LocalizedText;
  purpose: LocalizedText;
  appearance: DynamicPluginAppearance;
  capabilities: readonly AppPluginCapability[];
  code: DynamicPluginCode;
  assets?: readonly DynamicPluginAsset[];
}>;

export type DynamicPluginRunMode = 'run' | 'update';

export type DynamicClientPluginApi = Readonly<{
  pluginId: string;
  packageId: string;
  assets: Readonly<{
    url(path: string): string;
  }>;
  UiSlot: typeof UiSlot;
}>;

export type DynamicClientPluginActivation = Readonly<{
  apply: import('./types').AppPluginDefinition['apply'];
}>;

export type PortableDynamicClientPlugin = Readonly<{
  name: LocalizedText;
  purpose: LocalizedText;
  appearance: DynamicPluginAppearance;
  capabilities: readonly AppPluginCapability[];
  code: DynamicPluginCode;
  assets: readonly DynamicPluginAsset[];
}>;
