import type { ThemeRuntime, ThemeSnapshot, ThemeTokenValues } from '@ririv/theme-runtime';

/** 先计算差异，实际写入时才需要抑制颜色过渡。 */
function prepareRule(
  style: CSSStyleDeclaration,
  previous: ThemeTokenValues,
  next: ThemeTokenValues,
): (() => void) | null {
  const removed = Object.keys(previous).filter((name) => !Object.hasOwn(next, name));
  const changed = Object.entries(next).filter(([name, value]) => previous[name as `--${string}`] !== value);
  if (!removed.length && !changed.length) return null;
  return () => {
    for (const name of removed) style.removeProperty(name);
    for (const [name, value] of changed) style.setProperty(name, value);
  };
}

export const THEME_SWITCHING_CLASS = 'theme-switching';

/**
 * 切换主题时，CSS 会在这一帧关闭页面过渡，避免颜色渐变与相邻表面瞬间换色不同步。
 * 只过渡位置和宽度的选中滑块不受影响。
 */
function createTransitionSuppressor(documentRoot: Document) {
  const root = documentRoot.documentElement;
  const view = documentRoot.defaultView;
  let frame: number | null = null;

  const release = (): void => {
    if (frame !== null) view?.cancelAnimationFrame(frame);
    frame = null;
    root.classList.remove(THEME_SWITCHING_CLASS);
  };

  return {
    run(apply: () => void): void {
      if (!view) {
        apply();
        return;
      }
      if (frame !== null) view.cancelAnimationFrame(frame);
      root.classList.add(THEME_SWITCHING_CLASS);
      apply();
      // 强制在禁用过渡的状态下完成样式计算，新颜色才会直接生效而不是从旧值过渡。
      void view.getComputedStyle(root).color;
      frame = view.requestAnimationFrame(() => {
        frame = null;
        root.classList.remove(THEME_SWITCHING_CLASS);
      });
    },
    release,
  };
}

/** 两条互斥规则共用原变量名；明暗切换只改变根元素的类名。 */
export function installThemePresenter(
  theme: ThemeRuntime,
  documentRoot: Document = document,
): () => void {
  const root = documentRoot.documentElement;
  const transitions = createTransitionSuppressor(documentRoot);
  const style = documentRoot.createElement('style');
  style.dataset.themeTokens = '';
  style.textContent = ':root:not(.dark) {} :root.dark {}';
  documentRoot.head.append(style);
  const rules = style.sheet!.cssRules;
  const light = (rules[0] as CSSStyleRule).style;
  const dark = (rules[1] as CSSStyleRule).style;
  let applied: ThemeSnapshot['tokensByScheme'] = { light: {}, dark: {} };

  const apply = ({ scheme, tokensByScheme }: ThemeSnapshot) => {
    const isDark = scheme === 'dark';
    const schemeChanged = root.classList.contains('dark') !== isDark;
    const updated = applied !== tokensByScheme;
    const writeLight = updated ? prepareRule(light, applied.light, tokensByScheme.light) : null;
    const writeDark = updated ? prepareRule(dark, applied.dark, tokensByScheme.dark) : null;
    applied = tokensByScheme;
    if (!schemeChanged && !writeLight && !writeDark) return;

    const write = () => {
      writeLight?.();
      writeDark?.();
      if (schemeChanged) root.classList.toggle('dark', isDark);
    };
    if (schemeChanged || (isDark ? writeDark : writeLight)) transitions.run(write);
    else write();
  };

  apply(theme.getSnapshot());
  documentRoot.getElementById('theme-first-paint')?.remove();
  const unsubscribe = theme.subscribe(apply);
  return () => {
    unsubscribe();
    transitions.release();
    root.classList.remove('dark');
    style.remove();
  };
}
