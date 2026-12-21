import type { Component, Snippet } from 'svelte';

export type MenuIcon = Component<{ size?: number | string; class?: string }>;

export interface ActionMenuItem {
  id: string;
  label: string;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  checked?: boolean;
  icon?: MenuIcon;
  separatorBefore?: boolean;
  meta?: Snippet;
  onSelect: () => void;
}
