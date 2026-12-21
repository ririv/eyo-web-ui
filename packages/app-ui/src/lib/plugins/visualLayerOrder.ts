import { UiSlot, type UiListSlotEntryReference } from '@ririv/app-plugin-runtime';

export type VisualLayerSlot =
  | typeof UiSlot.ShellBackground
  | typeof UiSlot.MainContentBackground;

export type VisualLayerOrderGroup = Readonly<{
  name: VisualLayerSlot;
  entries: readonly Readonly<{
    reference: UiListSlotEntryReference;
    pluginName: string;
  }>[];
}>;
