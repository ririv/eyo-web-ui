/*
 * jsdom 没有实现 matchMedia，而组件树里有依赖它的响应式查询。这里给一个恒为
 * 不匹配的替身，让组件能挂载起来。需要断言媒体查询分支的测试应当自己覆盖它，
 * 不要依赖这个默认值表达「桌面」或「移动」。
 */
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

/*
 * Node 26 暴露了一个未配置时返回 undefined 的实验性 localStorage 属性，可能遮住
 * jsdom 提供的实现。组件中的语言运行时直接读取全局 localStorage，因此测试环境要
 * 明确绑定到当前 jsdom window 的存储。
 */
if (typeof window !== 'undefined') {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() {
        return values.size;
      },
      clear() {
        values.clear();
      },
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      key(index: number) {
        return Array.from(values.keys())[index] ?? null;
      },
      removeItem(key: string) {
        values.delete(key);
      },
      setItem(key: string, value: string) {
        values.set(key, value);
      },
    } satisfies Storage,
  });
}

/*
 * jsdom 也没有实现 Web Animations API。Svelte 5 的 transition 指令依赖
 * element.animate，缺了它带 transition 的分支会在渲染时出错，表现为元素根本
 * 不出现 —— 排查时很容易误判成组件逻辑没走通。
 *
 * 这个替身只保证调用不炸，不模拟时间推进。要断言动画过程的测试不能依赖它。
 */
if (typeof Element !== 'undefined' && !Element.prototype.getAnimations) {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  });
}
// jsdom 没有滚动布局；位置由浏览器验证，组件测试可单独替换此方法断言调用。
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
if (typeof Element !== 'undefined' && !Element.prototype.animate) {
  Element.prototype.animate = function stubAnimate() {
    const animation = {
      cancel: () => {},
      finish: () => {},
      play: () => {},
      pause: () => {},
      reverse: () => {},
      currentTime: 0,
      playbackRate: 1,
      startTime: 0,
      onfinish: null,
      oncancel: null,
      finished: Promise.resolve(),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    // 替身只实现 Svelte transition 用到的成员，两步断言绕过接口完整性检查。
    return animation as unknown as Animation;
  };
}

/*
 * jsdom 不提供 Range 的布局矩形。输入框的选区滚动逻辑会在下一帧读取它；
 * 这里只提供零尺寸矩形，不把测试替身当作真实布局测量。
 */
if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
}
if (typeof Range !== 'undefined' && !Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

// jsdom 没有布局变化；需要测量行为的用例应当主动派发观察结果。
if (typeof window !== 'undefined' && typeof ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
