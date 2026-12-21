import { opencodeIconUrl } from '@ririv/icons';
import { expect, it } from 'vitest';
import { providerIconAsset } from './providerIconAssets';

it('OpenCode Go 在设置和模型选择器使用同一枚主题色品牌图标', () => {
  const icon = { type: 'mask', src: opencodeIconUrl };
  expect(providerIconAsset('opencode-go', 'mono')).toEqual(icon);
  expect(providerIconAsset('opencode-go', 'color')).toEqual(icon);
});
