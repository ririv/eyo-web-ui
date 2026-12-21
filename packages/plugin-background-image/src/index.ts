import {
  defineAppPlugin,
  parseAppPluginRange,
  readImageAppPluginConfiguration,
  loadAppPluginImage,
  UiSlot,
} from '@ririv/app-plugin-runtime';
import { backgroundImagePluginManifest } from './manifest';
import { loadBackgroundImage } from './loadImage';
import { mainContentMaskColor, mainContentMaskField } from './mainContentMask';

export const backgroundImagePlugin = defineAppPlugin({
  ...backgroundImagePluginManifest,
  async apply(context) {
    const source = readImageAppPluginConfiguration(context, 'image');
    if (source.type === 'none') return;
    const opacity = parseAppPluginRange(
      context.appPluginConfiguration?.chatMaskOpacity,
      mainContentMaskField,
    );
    const url =
      source.type === 'url'
        ? source.url
        : URL.createObjectURL(await loadAppPluginImage(source.assetId));
    const release = () => {
      if (source.type === 'local') URL.revokeObjectURL(url);
    };
    try {
      // 先解码再注册背景；失效网址或损坏图片进入插件失败状态，不展示破图。
      const image = await loadBackgroundImage(url);
      // 遮罩是主内容背景 Slot 中的独立视觉层，不写入主题状态。
      if (opacity > 0) {
        context.uiSlots.register(context, {
          name: UiSlot.MainContentBackground,
          id: 'infinity.background-image.main-content-mask',
          renderer: {
            mount(host) {
              const mask = document.createElement('div');
              mask.setAttribute('aria-hidden', 'true');
              mask.style.cssText = `position:absolute;inset:0;pointer-events:none;background:${mainContentMaskColor(opacity)}`;
              host.append(mask);
              return () => mask.remove();
            },
          },
        });
      }
      context.uiSlots.register(context, {
        name: UiSlot.ShellBackground,
        id: 'infinity.background-image.surface',
        renderer: {
          mount(host) {
            const background = image.cloneNode() as HTMLImageElement;
            background.alt = '';
            background.draggable = false;
            background.setAttribute('aria-hidden', 'true');
            // 图片层只负责绘制；主内容遮罩由独立 Slot 贡献管理。
            background.style.cssText =
              'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;pointer-events:none';
            host.append(background);
            return () => background.remove();
          },
        },
      });
      return release;
    } catch (error) {
      release();
      throw error;
    }
  },
});

export { backgroundImagePluginManifest } from './manifest';
