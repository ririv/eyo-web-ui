import { AppPluginCapability, AppPluginServiceKey, createSvgPluginIcon, defineAppPluginManifest } from '@ririv/app-plugin-runtime';

export const filePreviewPluginManifest = defineAppPluginManifest({
  id: 'builtin.file-preview',
  version: '0.0.1',
  name: { en: 'File preview', zh: '文件预览' },
  description: {
    en: 'Preview documents, images, media and source files.',
    zh: '预览文档、图片、媒体和源文件。',
  },
  icon: createSvgPluginIcon([
    { d: 'M11.5 2h-6A2.5 2.5 0 0 0 3 4.5v12A2.5 2.5 0 0 0 5.5 19h8a2.5 2.5 0 0 0 2.5-2.5V6.5Z', fill: '#3D8BFF' },
    { d: 'M11.5 2v2.5a2 2 0 0 0 2 2H16Z', fill: '#A9CFFF' },
    { d: 'M6.5 10h6', stroke: '#ffffff' },
    { d: 'M6.5 13.5h3.5', stroke: '#ffffff' },
    { d: 'm19.6 19.6 2.4 2.4', stroke: '#5B6475', strokeWidth: 2.6 },
    { d: 'M17 13a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z', fill: '#D6F1FF', stroke: '#1E7CE0', strokeWidth: 1.6 },
  ]),
  capabilities: [AppPluginCapability.AppContributions],
  provides: [AppPluginServiceKey.FilePreview],
});
