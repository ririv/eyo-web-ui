<script lang="ts">
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import MessageComponent, { type Message } from './Message.svelte';

  // 显式通过 Prop 接收 Store 实例
  interface Props {
    store: {
      list: Message[];
      remove: (id: number) => void;
    };
  }

  let { store }: Props = $props();
</script>

<!-- 容器横跨宿主宽度并居中排列，四周避让安全区；容器本身不拦截点击。 -->
<div class="message-container" aria-live="polite">
  {#each store.list as message (message.id)}
    <div class="message-slot" animate:flip={{ duration: 220, easing: cubicOut }}>
      <MessageComponent {...message} onClose={() => store.remove(message.id)} />
    </div>
  {/each}
</div>

<style>
  .message-container {
    position: absolute;
    top: calc(env(safe-area-inset-top, 0px) + 8px);
    left: 0;
    right: 0;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-left: max(12px, env(safe-area-inset-left, 0px));
    padding-right: max(12px, env(safe-area-inset-right, 0px));
    pointer-events: none;
  }

  .message-slot {
    display: flex;
    justify-content: center;
    max-width: min(420px, 100%);
  }
</style>
