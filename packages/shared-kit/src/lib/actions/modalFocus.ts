/** 模态层共享焦点隔离：只允许最上层处理键盘，关闭后恢复触发位置。 */
const layers: HTMLElement[] = [];
const isolation = new WeakMap<HTMLElement, { count: number; original: boolean }>();

export function modalFocus(node: HTMLElement, onClose: () => void) {
  const previousFocus = document.activeElement;
  const isolated: HTMLElement[] = [];
  let active = true;
  layers.push(node);

  // 沿祖先链隔离兄弟节点，不把包含当前弹层的容器一起禁用。
  for (
    let current: HTMLElement | null = node;
    current?.parentElement;
    current = current.parentElement
  ) {
    for (const sibling of current.parentElement.children) {
      if (sibling === current || !(sibling instanceof HTMLElement)) continue;
      isolated.push(sibling);
      const lease = isolation.get(sibling) ?? { count: 0, original: sibling.inert };
      lease.count += 1;
      isolation.set(sibling, lease);
      sibling.inert = true;
    }
    if (current.parentElement === document.body) break;
  }

  const focusable = () =>
    Array.from(
      node.querySelectorAll<HTMLElement>(
        'button, input, textarea, select, a[href], [tabindex], [contenteditable="true"]',
      ),
    ).filter(
      (element) =>
        element.tabIndex >= 0 &&
        !element.matches(':disabled') &&
        !element.closest('[inert], [hidden]') &&
        getComputedStyle(element).display !== 'none' &&
        getComputedStyle(element).visibility !== 'hidden',
    );

  const focusFirst = () => {
    const candidates = focusable();
    const target =
      candidates.find((element) => element.hasAttribute('data-initial-focus')) ??
      candidates.find((element) => element.matches('input, textarea')) ??
      candidates[0] ??
      node;
    target.focus({ preventScroll: true });
  };
  node.tabIndex = -1;
  queueMicrotask(() => {
    if (active && layers.at(-1) === node) focusFirst();
  });

  function keydown(event: KeyboardEvent) {
    if (layers.at(-1) !== node || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    } else if (event.key === 'Tab') {
      const candidates = focusable();
      const index = candidates.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey ? index - 1 : index + 1;
      if (index < 0 || next < 0 || next >= candidates.length) {
        event.preventDefault();
        (event.shiftKey ? (candidates.at(-1) ?? node) : (candidates[0] ?? node)).focus();
      }
    }
  }
  function focusin(event: FocusEvent) {
    if (layers.at(-1) === node && !node.contains(event.target as Node)) focusFirst();
  }
  document.addEventListener('keydown', keydown, true);
  document.addEventListener('focusin', focusin);

  return {
    update(close: () => void) {
      onClose = close;
    },
    destroy() {
      active = false;
      const wasTop = layers.at(-1) === node;
      layers.splice(layers.indexOf(node), 1);
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('focusin', focusin);
      // 嵌套弹层可能先卸载下层；最后一个使用者退出时才解除隔离。
      for (const element of isolated) {
        const lease = isolation.get(element)!;
        lease.count -= 1;
        if (lease.count === 0) {
          element.inert = lease.original;
          isolation.delete(element);
        }
      }
      if (
        wasTop &&
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected &&
        !previousFocus.closest('[inert]')
      )
        previousFocus.focus({ preventScroll: true });
    },
  };
}
