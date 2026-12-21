import { onMount } from 'svelte';

/**
 * 响应式媒体查询 Hook (Svelte 5 版)
 *
 * 使用 window.matchMedia 监听屏幕尺寸变化。
 *
 * @param query 媒体查询字符串，例如 "(max-width: 768px)"
 * @returns 包含 matches 属性的对象，通过 getter 保持响应式
 *
 * 浏览器内同步读取初值，不先构造一次错误的窄屏分支；SSR 初始 matches 为 false。
 * 如果在首屏关键布局中使用 {#if matches}，可能会导致 Hydration 时的视觉闪烁。
 * 纯样式优先使用 CSS，结构切换由父组件持有一次判断并传给子组件。
 * 宿主的 CSS 与脚本断点必须使用同一份定义，不能分别维护 rem 和 px 两套阈值。
 */
export function useMediaQuery(query: string) {
  const media = typeof window === 'undefined' ? null : window.matchMedia(query);
  // CSS 在首帧就已生效，脚本也必须从同一时刻的真实结果开始，避免宽屏先挂载手机结构。
  let matches = $state(media === null ? false : media.matches);

  onMount(() => {
    if (media === null) return;
    // 创建组件与挂载之间仍可能改变尺寸，因此订阅前再同步一次。
    matches = media.matches;

    // 监听状态变化
    const listener = (e: MediaQueryListEvent) => {
      matches = e.matches;
    };

    media.addEventListener('change', listener);
    // 组件卸载时自动清理监听器，防止内存泄漏
    return () => media.removeEventListener('change', listener);
  });

  return {
    get matches() {
      return matches;
    },
  };
}

/**
 * 快捷 Hook：判断是否为精确指针设备（通常指鼠标）
 */
export function useIsFinePointer() {
  return useMediaQuery('(pointer: fine)');
}
