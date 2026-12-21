import type { Snippet } from 'svelte';
import type { ActionMenuItem } from './ActionMenuItem';

export interface StyledSelectOption {
  id: string;
  label: string;
}

/** 自定义弹层时传入的上下文；默认弹层是桌面菜单，应用可换成自适应抽屉等。 */
export interface StyledSelectMenuContext {
  open: boolean;
  items: ActionMenuItem[];
  triggerElement: HTMLElement | undefined;
  onClose: () => void;
}

export type StyledSelectMenu = Snippet<[StyledSelectMenuContext]>;
