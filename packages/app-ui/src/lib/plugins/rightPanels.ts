import type { UiIcon } from '@ririv/app-plugin-runtime';

export type RightPanelInputMode = 'touch' | 'pointer' | 'hybrid';

/** 可在右侧面板中打开的一项内容，由插件的 rightPanel 贡献映射而来。 */
export type RightPanelEntry = Readonly<{
  id: string;
  title: string;
  icon: UiIcon;
}>;

/** 顶栏右侧面板入口的状态与操作；没有可用面板时宿主不提供入口。 */
export type RightPanelControl = Readonly<{
  panels: readonly RightPanelEntry[];
  open: boolean;
  inputMode: RightPanelInputMode;
  canSwipeOpen: boolean;
  onOpen(panelId: string): void;
  onClose(): void;
}>;
