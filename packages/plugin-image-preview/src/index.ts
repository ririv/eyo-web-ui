import { AppPluginServiceKey, defineAppPlugin } from '@ririv/app-plugin-runtime';
import ImageViewer from './ImageViewer.svelte';
import { imagePreviewManifest } from './manifest';

export const imagePreviewPlugin = defineAppPlugin({
  ...imagePreviewManifest,
  apply(context) {
    context.appContributions.register(context, {
      id: imagePreviewManifest.id,
      type: 'preview',
      service: AppPluginServiceKey.ImagePreview,
      View: ImageViewer,
    });
  },
});
