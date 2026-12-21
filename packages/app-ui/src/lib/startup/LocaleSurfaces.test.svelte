<script lang="ts">
  import GeneralPage from '../../views/settings/pages/GeneralPage.svelte';
  import { input_message_label } from '../paraglide/messages.js';
  import { chat_selection_copy } from '../../../../agent-ui/src/paraglide/messages.js';
  import { office_preview_downloading } from '../../../../plugin-file-preview/src/paraglide/messages.js';
  import { image_viewer_zoom_in } from '../../../../plugin-image-preview/src/paraglide/messages.js';

  let draft = $state('');
</script>

<GeneralPage />
<input aria-label={input_message_label()} bind:value={draft} />
<span data-copy>{chat_selection_copy()}</span>
<span data-file>{office_preview_downloading()}</span>
<span data-image>{image_viewer_zoom_in()}</span>
