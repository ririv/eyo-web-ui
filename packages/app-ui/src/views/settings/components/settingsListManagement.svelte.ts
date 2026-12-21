import { useMediaQuery } from '@ririv/shared-kit-svelte';
import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';

export function useSettingsListManagement(prepare?: (enter: () => void) => void) {
  const wideViewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  let managing = $state(false);
  const mode = $derived(wideViewport.matches ? 'wide' : managing ? 'manage' : 'browse');

  function reset() {
    managing = false;
  }
  $effect(() => {
    if (wideViewport.matches) reset();
  });

  function toggle() {
    if (mode === 'wide') return;
    if (mode === 'manage') {
      reset();
      return;
    }
    const enter = () => {
      if (!wideViewport.matches) managing = true;
    };
    // 有详情草稿的列表可先处理离开编辑，再进入管理。
    if (prepare) prepare(enter);
    else enter();
  }

  return {
    get mode() {
      return mode;
    },
    toggle,
    reset,
  };
}
