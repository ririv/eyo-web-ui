<script lang="ts">
  import { getContext, onMount, untrack } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import * as m from '$lib/paraglide/messages.js';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { appView } from '$lib/stores/appState.svelte';
  import { appPlatform } from '$lib/stores/appPlatform.svelte';
  import { settings } from '$lib/stores/settings.svelte';
  import { findModelConnection } from './models/modelConnections';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import PageStack from '$lib/navigation/PageStack.svelte';
  import NavigationPageSurface from '$lib/components/ui/NavigationPageSurface.svelte';
  import PageHeader from '$lib/components/ui/PageHeader.svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import SettingsNav from './SettingsNav.svelte';
  import ThirdPartyLicenses from './pages/ThirdPartyLicenses.svelte';
  import SettingsDetail, { type SettingsDetailEntry } from './SettingsDetail.svelte';
  import { composerPetRuntime } from '$lib/viewport/composerPet';
  import { findSettingsPage, visibleSettingsPages, type SettingsPage, type SettingsPageId } from './settingsPages';
  import { deviceUseKind } from './deviceUse';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);

  // 窗口容器是布局的唯一决策者。子组件不能再通过媒体查询决定另一套结构，
  // 否则会出现桌面双栏窗口内仍保留手机标题、返回按钮和导航箭头的混合形态。
  // 这里传递的是带有整页／浮窗及导航语义的结构状态；普通间距、字号等纯样式
  // 仍由 CSS 负责，不要求把同一份 DOM 的响应式排列全部改成 JS 分支。
  let { layout }: { layout: LayoutMode } = $props();
  const splitLayout = $derived(layout === 'split');
  const topEdge = $derived(splitLayout ? 'panel' : 'screen');
  const navigateUp = () => appView.navigateUp();

  /**
   * 移动端是栈式导航：null 表示停在分组列表，选中后推进二级页。
   * 桌面端左右并排，没有选中时默认展示第一页；选择结果由应用路由统一保存。
   */
  const requestedPage = $derived(appView.settingsPage);
  const pageAvailable = $derived(requestedPage === null ||
    visibleSettingsPages($composerPetRuntime).some((page) => page.id === requestedPage));
  const selected = $derived<SettingsPageId | null>(pageAvailable ? requestedPage : null);
  const phoneHistoryAvailable = $derived(appView.phoneControlHistoryOpen && deviceUseKind(appPlatform.os) === 'phone');
  // 应用统一滚动条会占布局宽度，这里用浮层滚动条，避免内容在可滚动时左右不对称。
  let navScroll = $state<HTMLElement>();
  let navContent = $state<HTMLElement>();

  const detail = $derived.by((): SettingsDetailEntry => {
    const definition = findSettingsPage(selected ?? 'models');
    const root = detailRoot(definition);
    if (definition.id === 'models') {
      const location = appView.modelSettingsLocation;
      if (location.type === 'list') return { ...root, content: { type: 'models', providerId: null } };
      return {
        ...root,
        key: `models/${location.providerId}`,
        depth: 1,
        title: findModelConnection(location.providerId).title,
        content: { type: 'models', providerId: location.providerId },
      };
    }
    if (definition.id === 'execution') {
      const connection = appView.sshConnection;
      // 新建保存后路由换成真实 id，但仍是同一个编辑页，不重新挂载。
      return {
        ...root,
        key: connection === null ? root.key : 'execution/ssh-connection',
        depth: connection === null ? 0 : 1,
        content: { type: 'execution', connection },
      };
    }
    if (definition.id === 'about' && appView.thirdPartyLicensesOpen) {
      return {
        ...root, key: 'about/licenses', depth: 1,
        title: m.about_dependencies,
        content: { type: 'page', component: ThirdPartyLicenses },
      };
    }
    if (definition.id === 'device-use' && phoneHistoryAvailable) {
      return {
        ...root, key: 'device-use/phone-control-history', depth: 1,
        title: m.phone_control_history_title,
        content: { type: 'phone-control-history' },
      };
    }
    return { ...root, content: { type: 'page', component: definition.component } };
  });
  const currentPage = $derived.by(():
    | { key: 'list'; depth: 0 }
    | { key: 'detail'; depth: 1; detail: SettingsDetailEntry } => {
    if (!splitLayout && selected === null) return { key: 'list', depth: 0 };
    return { key: 'detail', depth: 1, detail };
  });
  const parent = $derived(appView.parentRoute);
  const backPage = $derived(parent?.type === 'settings' && parent.page === null
    ? { key: 'list' as const, depth: 0 as const }
    : undefined);
  const detailBackPage = $derived.by((): SettingsDetailEntry | undefined => {
    if (parent?.type !== 'settings' || parent.page === null || detail.depth === 0) return;
    switch (parent.page) {
      case 'models':
      case 'execution':
      case 'about':
      case 'device-use': return baseDetail(findSettingsPage(parent.page));
    }
  });

  function baseDetail(definition: SettingsPage): SettingsDetailEntry {
    const root = detailRoot(definition);
    switch (definition.id) {
      case 'models': return { ...root, content: { type: 'models', providerId: null } };
      case 'execution': return { ...root, content: { type: 'execution', connection: null } };
      default: return { ...root, content: { type: 'page', component: definition.component } };
    }
  }

  function detailRoot(definition: SettingsPage) {
    // 离场页面在 Mock 切换平台时仍可能绘制一帧，保留它挂载时的标题。
    const deviceTitle = definition.id === 'device-use' ? definition.title() : null;
    return { key: definition.id, branch: definition.id, depth: 0,
      title: deviceTitle === null ? definition.title : () => deviceTitle };
  }

  $effect(() => {
    // 桌面端是并排的主从布局，必须始终有一个选中项，否则右栏内容与左栏高亮对不上。
    if (splitLayout && untrack(() => selected) === null) {
      appView.selectSettingsPage('models', true);
    }
  });

  // 平台专属页面在当前平台不可用时（书签直达或 Mock 切换平台）退回默认位置。
  $effect(() => {
    if (!pageAvailable) {
      appView.selectSettingsPage(untrack(() => splitLayout) ? 'models' : null, true);
    } else if (appView.phoneControlHistoryOpen && !phoneHistoryAvailable) {
      appView.selectSettingsPage('device-use', true);
    }
  });

  onMount(async () => {
    try {
      await settings.ensureLoaded(bridge);
    } catch (error) {
      console.error('加载设置失败', safeErrorKind(error));
    }
  });
</script>

{#snippet navigation()}
  <div class="flex min-w-0 flex-col {splitLayout ? 'w-72 flex-none shrink-0 bg-transparent' : 'flex-1'}">
    <PageHeader {layout} {topEdge} onBack={splitLayout ? undefined : navigateUp}>
      {#snippet content()}
        <!-- 桌面端左栏标题与导航行的图标左缘对齐，缩进对应 SettingsGroup 的 --settings-group-inline-inset。 -->
        <span class="font-medium text-text-primary {splitLayout ? 'pl-3' : ''}">{m.settings_title()}</span>
      {/snippet}
    </PageHeader>

    <div class="relative min-h-0 flex-1">
      <div
        id="settings-nav-scroll"
        bind:this={navScroll}
        class="overlay-scrollbar-target h-full overflow-y-auto px-3 pt-3 pb-10"
      >
        <div bind:this={navContent}>
          <SettingsNav {layout} {selected} onSelect={(id) => appView.selectSettingsPage(id)} />
        </div>
      </div>
      <OverlayScrollbar
        container={navScroll}
        content={navContent}
        controls="settings-nav-scroll"
        label={m.scrollbar_settings_nav()}
      />
    </div>
  </div>
{/snippet}

<NavigationPageSurface>
  {#if splitLayout}
    {@render navigation()}
  {/if}
  <PageStack page={currentPage} {backPage} {layout} animation={appView.navigationAnimation}>
    {#snippet children(page)}
      {#if page.key === 'list'}
        {@render navigation()}
      {:else}
        <PageStack page={page.detail} backPage={detailBackPage} {layout} animation={appView.navigationAnimation}>
          {#snippet children(detailPage)}
            <SettingsDetail {layout} {topEdge} page={detailPage} onBack={navigateUp} />
          {/snippet}
        </PageStack>
      {/if}
    {/snippet}
  </PageStack>
</NavigationPageSurface>
