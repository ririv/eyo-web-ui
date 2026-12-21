<script lang="ts">
  import type { IconProps } from './types';

  let { src, size = 24, label, class: className, ...rest }: IconProps & { src: string } = $props();
</script>

<span
  {...rest}
  class={className}
  style:display="inline-block"
  style:flex-shrink="0"
  style:background-color="currentColor"
  style:width={`${size}px`}
  style:height={`${size}px`}
  style:mask={`url("${src}") center / contain no-repeat`}
  style:-webkit-mask={`url("${src}") center / contain no-repeat`}
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
></span>
