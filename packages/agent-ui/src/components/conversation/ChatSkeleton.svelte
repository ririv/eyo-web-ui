<script lang="ts">
  import { Skeleton } from '@ririv/shared-kit-svelte';
</script>

<div class="flex w-full flex-col space-y-6 px-4 py-2">
  <!-- Round 1 -->
  <div class="flex flex-col space-y-3">
    <!-- User Question (Right Bubble) -->
    <div class="flex w-full justify-end">
      <div
        class="flex max-w-[80%] items-center justify-center rounded-2xl bg-bg-tertiary px-3.5 py-2"
      >
        <Skeleton class="h-3.5 w-36" />
      </div>
    </div>

    <!-- Agent Answer (Left Text Flow) -->
    <div class="flex w-full flex-col items-start space-y-2.5 py-1">
      <Skeleton class="h-4 w-28 rounded-md" />
      <Skeleton class="h-3.5 w-[94%] rounded-md" />
      <Skeleton class="h-3.5 w-[88%] rounded-md" />
      <Skeleton class="h-3.5 w-[72%] rounded-md" />
    </div>
  </div>

  <!-- Round 2 -->
  <div class="flex flex-col space-y-3">
    <!-- User Question (Right Bubble) -->
    <div class="flex w-full justify-end">
      <div class="flex max-w-[80%] flex-col space-y-1.5 rounded-2xl bg-bg-tertiary px-3.5 py-2">
        <Skeleton class="h-3.5 w-48" />
        <Skeleton class="h-3.5 w-36" />
      </div>
    </div>

    <!-- Agent Answer (Left Text Flow) -->
    <div class="flex w-full flex-col items-start space-y-2.5 py-1">
      <Skeleton class="h-4 w-36 rounded-md" />
      <Skeleton class="h-3.5 w-[96%] rounded-md" />
      <Skeleton class="h-3.5 w-[82%] rounded-md" />
      <Skeleton class="h-3.5 w-[45%] rounded-md" />
    </div>
  </div>
</div>
