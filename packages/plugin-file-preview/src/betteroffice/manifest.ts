import { AppPluginCapability, AppPluginServiceKey, createSvgPluginIcon, defineAppPluginManifest } from '@ririv/app-plugin-runtime';

export const betterOfficePreviewManifest = defineAppPluginManifest({
  id: 'builtin.betteroffice-preview',
  version: '0.0.1',
  name: { en: 'Office preview', zh: 'Office 预览' },
  description: {
    en: 'Preview Word, Excel and PowerPoint files on this device.',
    zh: '在当前设备上预览 Word、Excel 和 PowerPoint 文件。',
  },
  icon: createSvgPluginIcon([
    { d: 'M9.5 2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z', fill: '#E8613C' },
    { d: 'M7 4.5h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z', fill: '#21A366' },
    { d: 'M5 7.5h6a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5a2 2 0 0 1 2-2Z', fill: '#2B7CD3' },
    { d: 'M5.5 12.5h5', stroke: '#ffffff' },
    { d: 'M5.5 15.5h5', stroke: '#ffffff' },
    { d: 'm19.6 19.6 2.4 2.4', stroke: '#5B6475', strokeWidth: 2.6 },
    { d: 'M17 13a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z', fill: '#D6F1FF', stroke: '#1E7CE0', strokeWidth: 1.6 },
  ]),
  capabilities: [AppPluginCapability.AppContributions],
  provides: [AppPluginServiceKey.Office, AppPluginServiceKey.Word, AppPluginServiceKey.Excel, AppPluginServiceKey.PowerPoint],
});
