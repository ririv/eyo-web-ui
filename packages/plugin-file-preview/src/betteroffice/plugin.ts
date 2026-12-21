import { AppPluginServiceKey, defineAppPlugin } from '@ririv/app-plugin-runtime';
import { mount, unmount } from 'svelte';
import { officeFormatServices } from '../officeServices';
import { isOfficeFormat, previewFormat } from '../previewFormat';
import { betterOfficePreviewManifest } from './manifest';

export const betterOfficePreviewPlugin = defineAppPlugin({
  ...betterOfficePreviewManifest,
  apply(context) {
    for (const service of betterOfficePreviewManifest.provides) {
      context.appContributions.register(context, {
        id: service === AppPluginServiceKey.Office
          ? betterOfficePreviewManifest.id
          : `${betterOfficePreviewManifest.id}.${service}`,
        type: 'preview',
        service,
        renderer: {
          async mount(target, request, { signal }) {
            const format = previewFormat(request);
            if (!isOfficeFormat(format) ||
              (service !== AppPluginServiceKey.Office && officeFormatServices[format] !== service)) {
              throw new Error(`BetterOffice 的 ${service} 服务不支持该文件格式`);
            }
            const { default: Preview } = await import('./BetterOfficePreview.svelte');
            if (signal.aborted) return;
            const instance = mount(Preview, { target, props: {
              format, url: request.file.url, title: request.file.displayName,
            } });
            return () => unmount(instance);
          },
        },
      });
    }
  },
});
