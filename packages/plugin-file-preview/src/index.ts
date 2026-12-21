import { AppPluginServiceKey, defineAppPlugin } from '@ririv/app-plugin-runtime';
import { mount, unmount } from 'svelte';
import FilePreview from './components/FilePreview.svelte';
import { filePreviewPluginManifest } from './manifest';

export const filePreviewPlugin = defineAppPlugin({
  ...filePreviewPluginManifest,
  apply(context) {
    context.appContributions.register(context, {
      id: filePreviewPluginManifest.id,
      type: 'preview',
      service: AppPluginServiceKey.FilePreview,
      renderer: {
        mount(target, props) {
          const instance = mount(FilePreview, {
            target, props: { request: props, contributions: context.appContributions },
          });
          return () => unmount(instance);
        },
      },
    });
  },
});
