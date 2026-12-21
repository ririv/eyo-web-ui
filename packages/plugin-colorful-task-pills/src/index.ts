import { defineAppPlugin } from '@ririv/app-plugin-runtime';
import { colorfulTaskPillsPluginManifest } from './manifest';
import { createColorfulTaskTrack } from './appearance';

export const colorfulTaskPillsPlugin = defineAppPlugin({
  ...colorfulTaskPillsPluginManifest,
  apply(context) {
    context.appContributions.register(context, {
      type: 'taskTrackAppearance',
      id: colorfulTaskPillsPluginManifest.id,
      create: createColorfulTaskTrack,
    });
  },
});
