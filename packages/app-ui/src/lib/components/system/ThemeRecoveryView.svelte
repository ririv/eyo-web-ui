<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';

  let { error, onReset }: { error: Error; onReset: () => void } = $props();
</script>

<!-- 恢复界面不能依赖主题 token；所有颜色都在此处显式声明。 -->
<div class="flex min-h-full flex-1 items-center justify-center bg-[#f7f7f8] px-6 text-[#1f2937]">
  <div class="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-xl">
    <h1 class="text-base font-semibold">{m.app_theme_recovery_title()}</h1>
    <p class="mt-2 text-sm leading-6 text-[#596273]">{m.app_theme_recovery_description()}</p>
    <p class="mt-4 text-xs break-words text-[#b42318]">{error.message}</p>

    <button
      type="button"
      class="mt-5 w-full rounded-xl border border-black/10 bg-[#f7f7f8] px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[#eceef1]"
      onclick={onReset}
    >
      {m.app_theme_recovery_reset()}
    </button>
  </div>
</div>
