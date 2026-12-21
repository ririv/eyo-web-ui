import type { AppPluginRangeConfigurationField } from '@ririv/app-plugin-runtime';

export const mainContentMaskField: AppPluginRangeConfigurationField = {
  type: 'range',
  key: 'chatMaskOpacity',
  min: 0,
  max: 100,
  step: 1,
  unit: '%',
  defaultValue: 0,
  label: { en: 'Main content overlay', zh: '主内容遮罩强度' },
  description: {
    en: 'Covers the main content background with the theme color. Higher values make the image less visible. Applies after releasing the slider.',
    zh: '使用主题颜色覆盖主内容背景。数值越高，图片越淡；松开滑块后生效。',
  },
};

export function mainContentMaskColor(opacity: number): string {
  return `color-mix(in srgb, var(--color-main-content-background) ${opacity}%, transparent)`;
}
