<script lang="ts">
  import { useAgentUiHost } from '../../host.js';

  let { href, linkLabel }: { href: string; linkLabel?: string } = $props();
  const host = useAgentUiHost();
  const references = host.markdownReferenceLinks;

  function openReference(event: MouseEvent) {
    event.preventDefault();
    void host.openExternalUrl(href);
  }
</script>

{#if references}
  <a {href} data-markdown-reference class="inline-block max-w-full align-baseline" onclick={openReference}>
    <references.Label {href} {linkLabel} />
  </a>
{/if}
