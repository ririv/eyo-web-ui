/**
 * 关掉 iOS 长按可长按目标（链接、图片）时弹出的系统 callout。
 *
 * 用类而不是内联样式：Chrome 已经移除这个属性，`style.setProperty` 会被
 * CSSOM 直接丢弃，DOM 上不留任何痕迹，没法验证也没法排查。类名在任何
 * 浏览器里都留得住，规则本身只有 WebKit 会应用。
 *
 * 与 FROSTED_GLASS_EFFECT_CLASS 里处理 -webkit-backdrop-filter 的方式一致。
 */
export const TOUCH_CALLOUT_NONE_CLASS = '[-webkit-touch-callout:none]';
