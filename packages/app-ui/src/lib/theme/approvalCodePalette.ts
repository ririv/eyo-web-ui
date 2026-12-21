/** 审批命令统一使用 Web 的代码主题；原生只接收颜色，不复制色值。 */
export const APPROVAL_CODE_TOKENS = {
  background: '--color-code-background',
  foreground: '--color-code-foreground',
  comment: '--color-code-comment',
  punctuation: '--color-code-punctuation',
  keyword: '--color-code-keyword',
  string: '--color-code-string',
  variable: '--color-code-variable',
  literal: '--color-code-literal',
  builtin: '--color-code-builtin',
  title: '--color-code-title',
  meta: '--color-code-meta',
} as const;

export type ApprovalCodePalette = Record<keyof typeof APPROVAL_CODE_TOKENS, number>;

export function mapApprovalCodePalette(convert: (token: string) => number): ApprovalCodePalette {
  return Object.fromEntries(
    Object.entries(APPROVAL_CODE_TOKENS).map(([key, token]) => [key, convert(token)]),
  ) as ApprovalCodePalette;
}
