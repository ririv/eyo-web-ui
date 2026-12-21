<script lang="ts">
  import { registerCopyButton } from '../../clipboard/copyButton.js';
  import * as m from '../../paraglide/messages.js';

  registerCopyButton();

  let {
    content,
    title = m.common_copy(),
    class: className = '',
    selectionRoot,
  }: {
    content: string;
    title?: string;
    class?: string;
    selectionRoot?: HTMLElement;
  } = $props();

  function setSelectionRoot(node: HTMLElement, root: HTMLElement | undefined) {
    // DOM 容器只作为自定义元素属性传递，不序列化成 HTML 属性。
    const button = node as HTMLElement & { selectionRoot: HTMLElement | undefined };
    button.selectionRoot = root;
    return { update(next: HTMLElement | undefined) { button.selectionRoot = next; } };
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (宿主将焦点委托给 Shadow DOM 内的原生按钮) -->
<copy-button content={encodeURIComponent(content)} {title} use:setSelectionRoot={selectionRoot} class={className} tabindex="0"></copy-button>
