<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import { APP_ACTION_CONTROL_ICON_SIZE, APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS } from '$lib/styles/appControls';

  let {
    onclick,
    class: className = '',
  }: {
    onclick: () => void;
    class?: string;
  } = $props();
</script>

<button
  type="button"
  class="{APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS} {className}"
  {onclick}
  aria-label={m.chat_header_open_sidebar()}
  title={m.chat_header_open_sidebar()}
>
  <svg
    width={APP_ACTION_CONTROL_ICON_SIZE}
    height={APP_ACTION_CONTROL_ICON_SIZE}
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <path d="M2 6h14M2 12h10" />
  </svg>
</button>
