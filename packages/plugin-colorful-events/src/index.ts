import { defineAppPlugin } from '@ririv/app-plugin-runtime';
import { colorfulEventsPluginManifest } from './manifest';
import { COLORFUL_EVENTS_THEME } from './theme';

export { colorfulEventsPluginManifest } from './manifest';
export { COLORFUL_EVENTS_THEME } from './theme';

export const colorfulEventsPlugin = defineAppPlugin({
  ...colorfulEventsPluginManifest,
  apply(context) {
    context.theme.registerTheme(context, COLORFUL_EVENTS_THEME);
  },
});
