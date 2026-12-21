<script module lang="ts">
  export type TagType = 'file' | 'skill' | 'conversation' | 'default' | (string & {});

  interface TagConfig {
    icon: string; // HTML string for the SVG
    colors: string; // Tailwind classes
  }

  export interface TagVisualOptions {
    iconSrc?: string | null;
    brandColor?: string | null;
  }

  // Common styles
  // 胶囊在输入框里是原子内容；选中整段文字时仍需随原生选区高亮，不能 select-none。
  // 悬浮/按住反馈用 currentColor 叠层而非改背景色，品牌色胶囊的内联背景也能统一生效，深浅色模式无需分别配置。
  // 行高取父级行高减去上下内边距（line-height 中的 lh 指向父级），胶囊总高恰好等于一行文字，插入后不会撑高输入框。
  export const INLINE_TAG_CLASS =
    'relative inline-block max-w-full rounded-md px-1.5 py-0.5 leading-[calc(1lh-4px)] align-baseline whitespace-nowrap font-normal transition-transform duration-150 after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:bg-current after:opacity-0 after:transition-opacity after:duration-150 hover:after:opacity-[0.08] motion-safe:active:scale-95';
  export const INLINE_CONVERSATION_LABEL_CLASS = 'inline-block max-w-[calc(100%-1rem)] truncate align-bottom';
  const ICON_CLASSES = 'size-3.5 shrink-0 inline-block align-middle mr-0.5 -ml-0.5 -translate-y-px';

  // Pre-defined icons
  const ICONS = {
    file: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${ICON_CLASSES}"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>`,
    skill: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${ICON_CLASSES}"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    conversation: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${ICON_CLASSES}" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg>`,
    default: ``, // No icon by default
  };

  // 胶囊用于数据展示，用统一的中性色和不同图标区分类型。
  const NEUTRAL_COLORS = 'bg-surface-selected text-text-secondary';
  const COLORS = {
    file: NEUTRAL_COLORS,
    skill: NEUTRAL_COLORS,
    conversation: NEUTRAL_COLORS,
    default: NEUTRAL_COLORS,
  };

  // Registry for extensibility
  const registry: Record<string, TagConfig> = {
    file: { icon: ICONS.file, colors: COLORS.file },
    skill: { icon: ICONS.skill, colors: COLORS.skill },
    conversation: { icon: ICONS.conversation, colors: COLORS.conversation },
    default: { icon: ICONS.default, colors: COLORS.default },
  };

  /**
   * Registers or updates a tag configuration.
   * Useful for extending tag types at runtime.
   */
  export function registerTagType(type: string, config: TagConfig) {
    registry[type] = config;
  }

  /**
   * Helper to generate the HTML string for contenteditable usage.
   * Dynamically looks up styles and icons based on type.
   */
  function escapeAttribute(value: string) {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  }

  const brandStyle = (brandColor?: string | null) =>
    brandColor
      ? ` style="color: ${escapeAttribute(brandColor)}; background-color: color-mix(in srgb, ${escapeAttribute(brandColor)} 12%, transparent);"`
      : '';

  const iconHTML = (type: TagType, config: TagConfig, options?: TagVisualOptions) => {
    if (type === 'skill' && options?.iconSrc) {
      return `<img src="${escapeAttribute(options.iconSrc)}" alt="" class="${ICON_CLASSES} rounded-[3px] object-cover" draggable="false" />`;
    }
    return config.icon;
  };

  export const createTagHTML = (label: string, type: TagType, options?: TagVisualOptions) => {
    const config = registry[type] || registry.default;

    // Inject label into span
    const labelClasses = type === 'conversation'
      ? ` class="${INLINE_CONVERSATION_LABEL_CLASS}"`
      : '';
    const labelSpan = `<span${labelClasses}>${escapeAttribute(label)}</span>`;
    const style = brandStyle(type === 'skill' ? options?.brandColor : null);

    return `<span contenteditable="false" class="${INLINE_TAG_CLASS} cursor-default ${config.colors}" data-tag-type="${type}" data-tag-label="${escapeAttribute(label)}"${style}>${iconHTML(type, config, options)}${labelSpan}</span>`;
  };
</script>

<script lang="ts">
  import { type Snippet } from 'svelte';

  interface Props {
    label: string;
    icon?: Snippet; // Override icon via snippet
    iconSrc?: string | null;
    brandColor?: string | null;
    variant?: TagType;
    class: string;
    labelClass?: string;
    selected?: boolean;
    onremove?: () => void;
  }

  let {
    label,
    icon,
    iconSrc = null,
    brandColor = null,
    variant = 'default',
    class: className,
    labelClass = 'leading-normal',
    selected = false,
    onremove,
  }: Props = $props();

  // Reactive lookups
  let config = $derived(registry[variant] || registry.default);
  let inlineStyle = $derived(
    variant === 'skill' && brandColor
      ? `color: ${brandColor}; background-color: color-mix(in srgb, ${brandColor} 12%, transparent);`
      : undefined,
  );

</script>

<!--
  This component renders the "visual" equivalent of the HTML string.
  Useful for read-only displays outside of contenteditable.
-->
<span
  class="{className} {config.colors} {selected
    ? 'ring-2 ring-text-faint ring-offset-1 ring-offset-bg-primary'
    : ''}"
  style={inlineStyle}
  data-tag-type={variant}
  role="group"
  aria-label={label}
>
  {#if icon}
    <span class="mr-0.5 -ml-0.5 inline-flex size-3.5 shrink-0 items-center justify-center">
      {@render icon()}
    </span>
  {:else if variant === 'skill' && iconSrc}
    <img
      src={iconSrc}
      alt=""
      class="mr-0.5 -ml-0.5 inline-block size-3.5 shrink-0 -translate-y-px rounded-[3px] object-cover align-middle"
      draggable="false"
    />
  {:else if config.icon}
    {@html config.icon}
  {/if}<span class={labelClass}>{label}</span>
</span>
