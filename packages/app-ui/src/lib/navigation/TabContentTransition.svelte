<script lang="ts" generics="Key extends string">
  import { untrack, type Snippet } from 'svelte';
  import { tabContentDirection, type TabContentDirection } from './tabContentMotion';

  let { value, order, children }: { value: Key; order: readonly Key[]; children: Snippet<[Key, TabContentDirection]> } = $props();
  let previous = untrack(() => value);
  let direction = $state<TabContentDirection>('none');

  $effect.pre(() => {
    direction = tabContentDirection(order, previous, value);
    previous = value;
  });

</script>

{#key value}
  {@render children(value, direction)}
{/key}
