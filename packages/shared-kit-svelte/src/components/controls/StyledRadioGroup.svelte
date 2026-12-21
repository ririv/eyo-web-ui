<script lang="ts">
  type Option = {
    value: string;
    label: string;
  };

  interface Props {
    options: Option[];
    value?: string;
    name: string;
    class?: string;
    layout?: 'vertical' | 'horizontal';
    highlightValue?: string; // Changed from boolean to specific value
  }

  let {
    options,
    value = $bindable(),
    name,
    class: className,
    layout = 'vertical',
    highlightValue, // Changed from highlight
  }: Props = $props();
</script>

<div
  class="{className} flex {layout === 'vertical' ? 'flex-col gap-2' : 'flex-row'}
            relative"
>
  {#each options as option (option.value)}
    <label class="group relative flex cursor-pointer items-center rounded-md px-2 py-1 select-none">
      {#if highlightValue === option.value && value === option.value}
        <div
          class="animate-flash-red pointer-events-none absolute inset-0 rounded-md bg-danger/30"
        ></div>
      {/if}
      <input type="radio" {name} value={option.value} bind:group={value} class="peer sr-only" />

      <!-- The custom radio circle -->
      <div
        class="radio-circle border-el-default-border group-hover:border-el-primary peer-checked:border-el-primary flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all duration-200 ease-in-out"
      >
        <!-- The inner dot -->
        <div
          class="radio-dot h-2 w-2 rounded-full bg-transparent transition-all duration-200 ease-in-out"
        ></div>
      </div>

      <!-- The label text -->
      <span
        class="text-el-default-text group-hover:text-el-primary ml-[5px] text-sm transition-colors duration-200 ease-in-out"
      >
        {option.label}
      </span>
    </label>
  {/each}
</div>

<style>
  /*
      Tailwind's `peer-checked` only works on direct siblings.
      To style the inner dot (a child of a sibling), we use a standard CSS rule.
      This targets the `.radio-dot` only when the `.peer` input is checked.
      We use the CSS variable defined in `global.css`'s `@theme` block.
    */
  .peer:checked ~ .radio-circle > .radio-dot {
    background-color: var(--color-el-primary);
  }

  .animate-flash-red {
    animation: flashRed 1.5s ease-out forwards;
  }

  @keyframes flashRed {
    0% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
</style>
