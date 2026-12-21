export function createModelSelectorSearch({
  isOpen,
  hasModels,
}: {
  isOpen: () => boolean;
  hasModels: () => boolean;
}) {
  let viewport = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();
  let header = $state<HTMLDivElement>();
  let query = $state('');
  let overflow = $state(false);
  let unfilteredTop = 0;
  let unfilteredHeight = 0;
  const filtered = $derived(query.trim().length > 0);

  $effect(() => {
    const view = viewport;
    const list = content;
    const fixedHeader = header;
    if (!isOpen()) return;
    if (!hasModels() || !view || !list) {
      overflow = false;
      return;
    }
    if (filtered) return;

    function measure() {
      if (!view?.clientHeight) return;
      // 把搜索框占掉的高度加回去：只用完整列表本来需不需要滚动来判断。
      overflow = view.scrollHeight > view.clientHeight + (fixedHeader?.offsetHeight ?? 0);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(list);
    if (fixedHeader) observer.observe(fixedHeader);
    return () => observer.disconnect();
  });

  return {
    get viewport() { return viewport; },
    set viewport(value) { viewport = value; },
    get content() { return content; },
    set content(value) { content = value; },
    get header() { return header; },
    set header(value) { header = value; },
    get query() { return query; },
    set query(value) {
      if (!filtered && value.trim()) {
        unfilteredTop = viewport?.scrollTop ?? 0;
        unfilteredHeight = viewport?.clientHeight ?? 0;
      }
      query = value;
      if (viewport) viewport.scrollTop = 0;
    },
    get filtered() { return filtered; },
    get visible() { return filtered || overflow; },
    get unfilteredTop() { return unfilteredTop; },
    get filteredBasis() { return filtered ? unfilteredHeight : undefined; },
    reset() {
      query = '';
      overflow = false;
      unfilteredTop = 0;
      unfilteredHeight = 0;
    },
  };
}
