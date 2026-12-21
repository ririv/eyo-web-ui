<script lang="ts">
  import { AppTabs } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_PILL_TAB_CLASS } from '$lib/styles/appControls';
  import type { SidebarSearchScope } from './sidebarSearch.svelte';
  import { SIDEBAR_TASK_FOREGROUND_CLASS } from './sidebarTaskStyles';

  let {
    scope,
    onChange,
  }: {
    scope: SidebarSearchScope;
    onChange: (scope: SidebarSearchScope) => void;
  } = $props();

  const options: { value: SidebarSearchScope; label: string }[] = [
    { value: 'title', label: m.sidebar_search_scope_title() },
    { value: 'messages', label: m.sidebar_search_scope_messages() },
    { value: 'all', label: m.sidebar_filter_all() },
  ];
</script>

<AppTabs
  tabClass={APP_PILL_TAB_CLASS}
  inactiveTextClass={SIDEBAR_TASK_FOREGROUND_CLASS}
  indicatorClass="rounded-full"
  ariaLabel={m.sidebar_search_scope()}
  class="scrollbar-hide shrink-0"
  {options}
  value={scope}
  {onChange}
/>
