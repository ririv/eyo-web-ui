<script lang="ts">
  import { SvgIcon, terminalIconUrl } from '@ririv/icons';

  let {
    size = 18,
    class: className = '',
  }: {
    size?: number;
    class?: string;
  } = $props();
</script>

<SvgIcon src={terminalIconUrl} {size} class={className} />
