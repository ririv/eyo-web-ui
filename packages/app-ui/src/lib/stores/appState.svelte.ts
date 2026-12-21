import {
  formatAppRoute,
  pluginMarketplaceRoute,
  pluginPackageSettingsRoute,
  parseAppRoute,
  visibleAppRoute,
  type AppRoute,
  type PluginDetailTab,
  type PluginPackageSource,
  type PluginPackageTab,
  type PluginTab,
  type SettingsPageId,
} from '../navigation/appRoute';
import { flushSync } from 'svelte';
import type { NavDirection, NavigationAnimation } from '../navigation/viewTransition';
import { SPLIT_LAYOUT_MEDIA_QUERY } from '../viewport/layoutMode';
import { mcpPluginDetailKey, parseMcpPluginPage } from '../navigation/mcpPluginPage';
import type { MarketplacePluginRef } from '../plugins/pluginMarketplace';
import type { AppPluginHostCapabilities } from '../plugins/appPluginAvailability';
import { readSettingsShortcut, SETTINGS_SHORTCUT_KEY, settingsSection, settingsShortcutFor, type SettingsShortcut } from '../navigation/settingsEntry';

export const AppViewType = {
  Chat: 'chat',
  Plugins: 'plugins',
  Settings: 'settings',
} as const;

export type AppViewType = (typeof AppViewType)[keyof typeof AppViewType];

export type { PluginDetailTab, PluginTab, SettingsPageId } from '../navigation/appRoute';

export type RightPanelTab = {
  id: string;
  contributionId: string;
  instance: number;
};

export type RightPanelState =
  | { status: 'closed' }
  | {
      status: 'open';
      tabs: RightPanelTab[];
      activeTabId: RightPanelTab['id'];
    };

/**
 * 各路由在导航栈里的深度，决定视图切换的转场方向。
 *
 * 聊天是根，设置、插件和副屏都是从根推进的一层。同深度之间互相跳转没有
 * 前进后退的语义，按无方向处理。
 */
const ROUTE_DEPTH: Record<AppRoute['type'], number> = {
  chat: 0,
  conversation: 0,
  agentViewport: 1,
  plugins: 1,
  settings: 1,
};

class AppViewStore {
  current: AppViewType = $state(AppViewType.Chat);
  rightPanel: RightPanelState = $state({ status: 'closed' });
  activePluginTab: PluginTab = $state('discover');
  settingsPage: SettingsPageId | null = $state(null);
  /** 插件设置当前打开的详情项；null 表示停在列表。进入路由以便宿主返回键逐级退出。 */
  pluginDetail: string | null = $state(null);
  modelSettingsLocation = $state<{ type: 'list' } | { type: 'detail'; providerId: string }>({
    type: 'list',
  });
  /** 执行环境设置里打开的 SSH 编辑页；null 表示停在列表，profileId 为 null 表示新建。 */
  sshConnection = $state<{ profileId: string | null } | null>(null);
  get thirdPartyLicensesOpen() {
    return this.#route.type === 'settings' && this.#route.page === 'third-party-licenses';
  }

  get phoneControlHistoryOpen() {
    return this.#route.type === 'settings' && this.#route.page === 'phone-control-history';
  }
  /** 最近一次视图切换的方向，供转场使用。 */
  navDirection: NavDirection = $state('none');
  /** 本次路由的转场归属；下一次真实导航重设，同路由事件回声不覆盖。 */
  navigationAnimation: NavigationAnimation = $state('app');
  #routeDepth = ROUTE_DEPTH.chat;
  #routeKey: string | null = null;
  #route = $state.raw<AppRoute>({ type: 'chat' });
  #settingsShortcut = $state.raw<SettingsShortcut | null>(null);
  #pluginHost: AppPluginHostCapabilities = { localDictionary: false };
  get pluginPackageDetail() {
    const route = this.#route;
    if (
      route.type !== 'plugins' || (route.tab !== 'apps' && route.tab !== 'extensions')
      || route.detail === null || route.page === 'extensionSettings'
    ) return null;
    return {
      tab: route.tab,
      source: route.source === 'installed' ? 'installed' : 'builtIn',
      id: route.detail,
      page: route.page === 'info' ? 'info' : 'settings',
    } as const;
  }
  get appExtensionSettingsOpen() {
    const route = this.#route;
    return route.type === 'plugins' && route.detail !== null && route.page === 'extensionSettings';
  }
  get pluginMarketplacePage() {
    const route = this.#route;
    if (route.type !== 'plugins' || route.detail === null) return null;
    if (route.page === 'marketplace') return { type: 'list' } as const;
    if (route.page === 'marketplacePlugin') return { type: 'detail', reference: route.reference } as const;
    return null;
  }
  connectLocation(pluginHost: AppPluginHostCapabilities = { localDictionary: false }): () => void {
    this.#pluginHost = pluginHost;
    const sync = (animation: NavigationAnimation = 'app') => {
      const requested = parseAppRoute(window.location.hash);
      const route = visibleAppRoute(requested, undefined, this.#pluginHost);
      if (route !== requested) {
        window.history.replaceState(window.history.state, '', formatAppRoute(route));
      }
      this.#applyRoute(route, animation, readSettingsShortcut(window.history.state, route));
    };
    const onHashChange = () => sync();
    const onPopState = (event: PopStateEvent) => {
      // Safari 跟手返回已经完成视觉转场，必须同步更新目标 DOM，不能再播一遍。
      // 标准：https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-popstateevent-hasuavisualtransition
      if (event.hasUAVisualTransition) {
        flushSync(() => sync('browser'));
      } else {
        sync();
      }
    };
    sync();
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
      this.#pluginHost = { localDictionary: false };
    };
  }

  isRightPanelOpen(contributionId: string) {
    return (
      this.rightPanel.status === 'open' &&
      this.rightPanel.tabs.some((tab) => tab.contributionId === contributionId)
    );
  }

  switchToChat(replace = false) {
    this.#navigate({ type: 'chat' }, replace);
  }

  openConversationLink(threadId: string) {
    this.#navigate({ type: 'conversation', threadId });
  }

  showAgentViewport(route: Extract<AppRoute, { type: 'agentViewport' }>, replace: boolean) {
    this.#navigate(route, replace);
  }

  get canNavigateUp(): boolean {
    return this.parentRoute !== null;
  }

  get parentRoute(): AppRoute | null {
    return this.#parentRoute(this.#route);
  }

  /**
   * 回到当前页面的上一级。由快捷入口打开的设置页回到来源；
   * 正常设置栈按层级返回，不让宿主重进刚离开的子页。
   *
   * 已在根页面时返回 false，由调用方决定后续（宿主通常交给系统退出应用）。
   */
  navigateUp(): boolean {
    const parent = this.parentRoute;
    if (parent === null) return false;
    this.#navigate(parent, parent === this.#settingsShortcut?.origin);
    return true;
  }

  switchToPlugins(tab: PluginTab = 'discover') {
    this.#navigate({ type: 'plugins', tab, detail: null });
  }

  openPluginDetail(tab: PluginDetailTab, detail: string) {
    this.#navigate({ type: 'plugins', tab, detail });
  }

  openPluginPackage(id: string, source: PluginPackageSource, tab: PluginPackageTab) {
    this.#navigate(pluginPackageSettingsRoute(id, source, tab));
  }

  openPluginMarketplace() {
    this.#navigate(pluginMarketplaceRoute());
  }

  openMarketplacePlugin(reference: MarketplacePluginRef) {
    this.#navigate({ ...pluginMarketplaceRoute(), page: 'marketplacePlugin', reference });
  }

  openAppExtensionSettings() {
    this.#navigate({ type: 'plugins', tab: 'extensions', detail: 'global', page: 'extensionSettings' });
  }

  openPluginPackageInfo() {
    const route = this.#route;
    if (
      route.type !== 'plugins' || (route.tab !== 'apps' && route.tab !== 'extensions')
      || route.detail === null || route.page === 'extensionSettings'
    ) return;
    this.#navigate({
      type: 'plugins', tab: route.tab, detail: route.detail, page: 'info',
      ...(route.source === 'installed' ? { source: 'installed' } : {}),
    });
  }

  /** 回到当前标签的列表；详情项已失效时用 replace，避免返回键再次进入无效详情。 */
  closePluginDetail(replace = false) {
    this.#navigate({ type: 'plugins', tab: this.activePluginTab, detail: null }, replace);
  }

  switchToSettings() {
    this.#navigate({ type: 'settings', page: null });
  }

  openModelProvider(providerId: string) {
    this.#navigate({ type: 'settings', page: 'model-provider', providerId });
  }

  /** replace 用于新建后落到真实 id，或配置已被删除，避免返回键再进入失效页。 */
  openSshConnection(profileId: string | null, replace = false) {
    this.#navigate({ type: 'settings', page: 'ssh-connection', profileId }, replace);
  }

  openThirdPartyLicenses() {
    this.#navigate({ type: 'settings', page: 'third-party-licenses' });
  }

  openPhoneControlHistory() {
    this.#navigate({ type: 'settings', page: 'phone-control-history' });
  }

  selectSettingsPage(page: SettingsPageId | null, replace = false) {
    this.#navigate({ type: 'settings', page }, replace);
  }

  openRightPanel(contributionId: string, allowMultiple: boolean) {
    if (this.isRightPanelOpen(contributionId)) {
      if (this.rightPanel.status === 'open') {
        const existingTab = this.rightPanel.tabs.find(
          (tab) => tab.contributionId === contributionId,
        );
        if (existingTab) this.activateRightPanelTab(existingTab.id);
      }
      return;
    }

    this.createRightPanelTab(contributionId, allowMultiple);
  }

  createRightPanelTab(contributionId: string, allowMultiple: boolean) {
    if (!allowMultiple && this.isRightPanelOpen(contributionId)) return;

    const existingTabs =
      this.rightPanel.status === 'open'
        ? this.rightPanel.tabs.filter((tab) => tab.contributionId === contributionId)
        : [];
    const instance = Math.max(0, ...existingTabs.map((tab) => tab.instance)) + 1;
    const tab: RightPanelTab = {
      id: `${contributionId}-${instance}`,
      contributionId,
      instance,
    };

    if (this.rightPanel.status === 'closed') {
      this.rightPanel = {
        status: 'open',
        tabs: [tab],
        activeTabId: tab.id,
      };
      return;
    }

    this.rightPanel = {
      status: 'open',
      tabs: [...this.rightPanel.tabs, tab],
      activeTabId: tab.id,
    };
  }

  activateRightPanelTab(tabId: RightPanelTab['id']) {
    if (this.rightPanel.status !== 'open') return;
    if (!this.rightPanel.tabs.some((tab) => tab.id === tabId)) return;
    this.rightPanel.activeTabId = tabId;
  }

  closeRightPanelTab(tabId: RightPanelTab['id']) {
    if (this.rightPanel.status !== 'open') return;

    const tabs = this.rightPanel.tabs.filter((tab) => tab.id !== tabId);
    if (tabs.length === 0) {
      this.closeRightPanel();
      return;
    }

    const activeTabId =
      this.rightPanel.activeTabId === tabId ? tabs[0].id : this.rightPanel.activeTabId;
    this.rightPanel = { status: 'open', tabs, activeTabId };
  }

  closeRightPanel() {
    this.rightPanel = { status: 'closed' };
  }

  removeUnavailableRightPanelTabs(availableContributionIds: ReadonlySet<string>) {
    const rightPanel = this.rightPanel;
    if (rightPanel.status !== 'open') return;
    const tabs = rightPanel.tabs.filter((tab) => availableContributionIds.has(tab.contributionId));
    if (tabs.length === 0) {
      this.closeRightPanel();
      return;
    }

    const activeTabId = tabs.some((tab) => tab.id === rightPanel.activeTabId)
      ? rightPanel.activeTabId
      : tabs[0].id;
    this.rightPanel = { status: 'open', tabs, activeTabId };
  }

  #navigate(requested: AppRoute, replace = false) {
    const route = visibleAppRoute(requested, undefined, this.#pluginHost);
    const hash = formatAppRoute(route);
    if (this.#routeKey === hash) {
      this.navDirection = 'none';
      return;
    }
    const shortcut = settingsShortcutFor(this.#route, route, this.#settingsShortcut);
    const historyState = shortcut && {
      [SETTINGS_SHORTCUT_KEY]: {
        entry: formatAppRoute(shortcut.entry), origin: formatAppRoute(shortcut.origin),
      },
    };
    this.#applyRoute(route, 'app', shortcut);
    if (window.location.hash === hash) return;
    if (replace) {
      window.history.replaceState({ ...window.history.state, [SETTINGS_SHORTCUT_KEY]: undefined, ...historyState }, '', hash);
      return;
    }
    if (historyState) {
      window.history.pushState(historyState, '', hash);
      return;
    }
    window.location.hash = hash;
  }

  #parentRoute(route: AppRoute): AppRoute | null {
    switch (route.type) {
      case 'chat':
      case 'conversation':
        return null;
      case 'agentViewport':
        return { type: 'chat' };
      case 'plugins':
        if (route.tab === 'mcp') {
          const mcpPage = parseMcpPluginPage(route.detail);
          if (mcpPage.type === 'edit') {
            return {
              type: 'plugins', tab: 'mcp',
              detail: mcpPluginDetailKey({ type: 'server', name: mcpPage.name }),
            };
          }
        }
        if (route.tab === 'discover' && parseMcpPluginPage(route.detail).type === 'registry-server') {
          return { type: 'plugins', tab: 'discover', detail: mcpPluginDetailKey({ type: 'registry' }) };
        }
        if (route.detail !== null && route.page === 'info') {
          return pluginPackageSettingsRoute(route.detail, route.source === 'installed' ? 'installed' : 'builtIn', route.tab);
        }
        if (route.detail !== null && route.page === 'marketplacePlugin') return pluginMarketplaceRoute();
        return route.detail === null
          ? { type: 'chat' }
          : { type: 'plugins', tab: route.tab, detail: null };
      case 'settings':
        if (this.#settingsShortcut && formatAppRoute(this.#settingsShortcut.entry) === formatAppRoute(route)) {
          return this.#settingsShortcut.origin;
        }
        {
          const section = settingsSection(route);
          if (section) return section;
        }
        // 桌面端设置页是左右两栏，分组列表一直可见，不构成单独的一级。
        if (route.page === null || window.matchMedia(SPLIT_LAYOUT_MEDIA_QUERY).matches) {
          return { type: 'chat' };
        }
        return { type: 'settings', page: null };
    }
  }

  #applyRoute(route: AppRoute, animation: NavigationAnimation, shortcut: SettingsShortcut | null) {
    const routeKey = formatAppRoute(route);
    // 程序内导航会立即更新视图，随后的 hashchange 只是同一路由的回声。
    // 不重复计算方向，否则新页面的入场动画可能被改成无方向淡入。
    if (this.#routeKey === routeKey) return;
    this.navigationAnimation = animation;
    this.#routeKey = routeKey;
    this.#route = route;
    this.#settingsShortcut = shortcut;
    const nextDepth = shortcut ? ROUTE_DEPTH[shortcut.origin.type] + 1 : ROUTE_DEPTH[route.type];
    this.navDirection =
      nextDepth > this.#routeDepth ? 'forward' : nextDepth < this.#routeDepth ? 'backward' : 'none';
    this.#routeDepth = nextDepth;

    switch (route.type) {
      case 'agentViewport':
        this.current = AppViewType.Chat;
        this.closeRightPanel();
        return;
      case 'chat':
      case 'conversation':
        this.current = AppViewType.Chat;
        return;
      case 'plugins':
        this.current = AppViewType.Plugins;
        this.activePluginTab = route.tab;
        this.pluginDetail = route.detail;
        this.closeRightPanel();
        return;
      case 'settings':
        this.current = AppViewType.Settings;
        this.settingsPage =
          route.page === 'model-provider'
            ? 'models'
            : route.page === 'ssh-connection'
              ? 'execution'
              : route.page === 'phone-control-history' ? 'device-use'
              : route.page === 'third-party-licenses' ? 'about' : route.page;
        this.sshConnection =
          route.page === 'ssh-connection' ? { profileId: route.profileId } : null;
        this.modelSettingsLocation =
          route.page === 'model-provider'
            ? { type: 'detail', providerId: route.providerId }
            : { type: 'list' };
        this.pluginDetail = null;
        this.closeRightPanel();
    }
  }
}

export const appView = new AppViewStore();
