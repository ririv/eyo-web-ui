// 按钮与图标按钮共用配色；Tailwind 的 hover 变体只在具备悬浮能力时生效。
export const buttonTones = {
  primary:
    'bg-accent-soft text-[color:var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent),transparent_84%)]',
  secondary: 'bg-surface-muted text-text-secondary hover:bg-surface-hover',
  subtle: 'bg-transparent text-text-muted hover:bg-surface-hover',
  solid: 'bg-[var(--accent)] text-primary-button-foreground shadow-app-control hover:bg-[color-mix(in_srgb,var(--accent),white_8%)]',
  danger: 'bg-transparent text-text-muted hover:bg-danger/10',
} as const;
