<script lang="ts">
  type Option = {
    value: string;
    label: string;
    icon?: string;
  };

  interface Props {
    options: Option[];
    value?: string | null; // Allow null for deselection
    name?: string; // kept for compatibility, but not used for input anymore
    allowDeselect?: boolean;
    onchange?: (value: string | null) => void;
    hasBorder?: boolean; // New prop for border control
  }

  let {
    options,
    value = $bindable(),
    allowDeselect = false,
    onchange,
    hasBorder = false, // Default to no border
  }: Props = $props();

  function handleClick(optionValue: string) {
    let newValue: string | null;
    if (allowDeselect && value === optionValue) {
      newValue = null; // Deselect
    } else {
      newValue = optionValue;
    }
    value = newValue;
    onchange?.(newValue);
  }
</script>

<!-- Container: Flex for border collapsing logic -->
<div class="flex {hasBorder ? 'isolate' : 'overflow-hidden rounded-md'}">
  {#each options as option (option.value)}
    <button
      class="flex h-8 w-8 items-center justify-center p-1 transition-colors focus:outline-none
             {hasBorder
        ? `-ml-[1px] border first:ml-0 first:rounded-l-md last:rounded-r-md
                   ${
                     value === option.value
                       ? 'z-10 border-accent bg-surface-base text-accent'
                       : 'z-0 border-border-strong bg-surface-base text-text-secondary hover:text-accent'
                   }`
        : `${
            value === option.value
              ? 'bg-accent-soft text-accent'
              : 'bg-transparent text-text-secondary hover:bg-surface-hover'
          }`}"
      onclick={() => handleClick(option.value)}
      title={option.label}
      type="button"
    >
      {#if option.icon}
        <img src={option.icon} alt={option.label} class="h-5 w-5" draggable="false" />
      {:else}
        <span class="px-2 text-sm whitespace-nowrap">{option.label}</span>
      {/if}
    </button>
  {/each}
</div>
