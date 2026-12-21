import { AppPluginCapability, AppPluginServiceKey, createSvgPluginIcon, defineAppPluginManifest } from '@ririv/app-plugin-runtime';

export const imagePreviewManifest = defineAppPluginManifest({
  id: 'builtin.image-preview',
  version: '0.0.1',
  name: { en: 'Image preview', zh: '图片预览' },
  description: {
    en: 'View images in chat and file previews.',
    zh: '在聊天和文件面板中查看、缩放和旋转图片。',
  },
  icon: createSvgPluginIcon([
    { d: 'M5.5 2h9A2.5 2.5 0 0 1 17 4.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 3 13.5v-9A2.5 2.5 0 0 1 5.5 2Z', fill: '#1FB5A0' },
    { d: 'M3 12l3.6-3.6a1.2 1.2 0 0 1 1.7 0L13 13.1 17 16H5.5A2.5 2.5 0 0 1 3 13.5Z', fill: '#ffffff', opacity: 0.85 },
    { d: 'm19.6 19.6 2.4 2.4', stroke: '#5B6475', strokeWidth: 2.6 },
    { d: 'M17 13a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z', fill: '#D6F1FF', stroke: '#1E7CE0', strokeWidth: 1.6 },
  ]),
  capabilities: [AppPluginCapability.AppContributions],
  provides: [AppPluginServiceKey.ImagePreview],
});
