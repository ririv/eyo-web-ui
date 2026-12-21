import { AppPluginCapability, defineAppPluginManifest, createSvgPluginIcon } from '@ririv/app-plugin-runtime';
import { mainContentMaskField } from './mainContentMask';

const icon = createSvgPluginIcon([
  { d: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z', fill: '#2F8CFF' },
  { d: 'M15.5 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4Z', fill: '#FFC83D' },
  {
    d: 'M3 15.5l4.8-4.8a1.2 1.2 0 0 1 1.7 0l4.5 4.5 1.8-1.8a1.2 1.2 0 0 1 1.7 0L21 17v1a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z',
    fill: '#34B36B',
  },
]);

export const backgroundImagePluginManifest = defineAppPluginManifest({
  id: 'infinity.background-image',
  version: '0.0.1',
  name: { en: 'Background image', zh: '背景图片' },
  description: {
    en: 'Use a local image or image URL as the background, with an adjustable main content overlay.',
    zh: '使用本地图片或图片网址作为背景，可调节主内容区域的遮罩强度。',
  },
  icon,
  capabilities: [AppPluginCapability.UiSlots],
  configuration: {
    renamedKeys: [{ from: 'mainContentMaskOpacity', to: 'chatMaskOpacity' }],
    fields: [
      {
        type: 'image',
        key: 'image',
        label: { en: 'Background image', zh: '背景图片' },
        description: {
          en: 'Images are centered and cropped to fill. Local images stay in this browser without uploading. Previewing or enabling a URL contacts the image host.',
          zh: '图片居中铺满，超出部分裁切。本地图片仅保存在此浏览器，不会上传；预览或启用网址图片时会访问图片服务器。',
        },
        defaultValue: { type: 'none' },
      },
      mainContentMaskField,
    ],
  },
});
