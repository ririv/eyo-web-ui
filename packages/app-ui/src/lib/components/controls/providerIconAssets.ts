import {
  anthropicColorIconUrl,
  anthropicIconUrl,
  deepseekColorIconUrl,
  deepseekIconUrl,
  openaiColorIconUrl,
  openaiIconUrl,
  opencodeIconUrl,
  type IconAsset,
} from '@ririv/icons';

export type ProviderIconVariant = 'mono' | 'color';

const monochromeIcons = new Map([
  ['openai', openaiIconUrl],
  ['openai-api', openaiIconUrl],
  ['deepseek', deepseekIconUrl],
  ['anthropic', anthropicIconUrl],
  ['opencode-go', opencodeIconUrl],
]);

const brandAssets = new Map<string, IconAsset>([
  // OpenAI 的品牌资源是单色，按主题着色以兼容深色背景。
  ['openai', { type: 'mask', src: openaiColorIconUrl }],
  ['openai-api', { type: 'mask', src: openaiColorIconUrl }],
  ['deepseek', { type: 'image', src: deepseekColorIconUrl }],
  ['anthropic', { type: 'image', src: anthropicColorIconUrl }],
]);

export function providerIconAsset(providerId: string, variant: ProviderIconVariant): IconAsset | null {
  const brand = variant === 'color' ? brandAssets.get(providerId) : undefined;
  if (brand) return brand;
  const mask = monochromeIcons.get(providerId);
  return mask ? { type: 'mask', src: mask } : null;
}
