<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import {
    editorRpc,
    subscribeNativeEditor,
    nativeControlActions,
    serializeNativePresentation,
    nativeEditorHost,
    type NativeEditorSnapshot,
    type NativeEditorMutation,
    type NativeComposerPresentation,
  } from '$lib/bridge/nativeEditor.svelte';
  import { observeNativePalette, type NativePalette } from '$lib/bridge/nativeTheme';
  let {
    documentKey,
    placeholder,
    label,
    presentation,
    reserveSpace = true,
    covered = false,
    onSnapshot,
    onFocusChange,
    onError,
  }: {
    documentKey: string;
    placeholder: string;
    label: string;
    presentation: NativeComposerPresentation;
    reserveSpace?: boolean;
    covered?: boolean;
    onSnapshot: (snapshot: NativeEditorSnapshot | null) => void;
    onFocusChange?: (focused: boolean) => void;
    onError: (error: unknown) => void;
  } = $props();
  const prefix = $props.id();
  let generation = 0;
  let snapshot = $state<NativeEditorSnapshot | null>(null);
  let activeId = $state<string | null>(null);
  let writes = Promise.resolve();
  let palette = $state<NativePalette | null>(null);
  const ready = $derived(palette !== null);
  const currentEditorId = $derived(snapshot?.editorId ?? null);
  onMount(() =>
    observeNativePalette((value) => {
      palette = value;
    }),
  );
  const projection = $derived({
    ...serializeNativePresentation(presentation),
    colors: palette,
    visibility:
      covered || nativeEditorHost.webOverlayDepth > 0 || nativeEditorHost.debugPanelOpen
        ? 'covered'
        : 'visible',
  });
  $effect(() => {
    const id = currentEditorId;
    if (!id || !ready) return;
    void editorRpc({
      action: 'configure',
      editorId: id,
      placeholder,
      label,
      presentation: projection,
    }).catch(onError);
  });
  function apply(value: NativeEditorSnapshot) {
    if (
      value.editorId !== activeId ||
      (snapshot?.editorId === value.editorId && snapshot.revision > value.revision)
    )
      return;
    const changed = snapshot?.focused !== value.focused;
    snapshot = value;
    onSnapshot(value);
    if (changed) onFocusChange?.(value.focused);
  }
  export function mutate(action: NativeEditorMutation) {
    const id = activeId;
    if (!id) return Promise.reject(new Error('原生输入栏尚未就绪'));
    const operation = writes.then(async () => {
      if (id !== activeId) throw new Error('原生输入目标已改变');
      apply(await editorRpc<NativeEditorSnapshot>({ ...action, editorId: id }));
    });
    writes = operation.catch(() => {});
    return operation;
  }
  export async function focus() {
    const id = activeId;
    if (!id) throw new Error('原生输入栏尚未就绪');
    await writes;
    if (id !== activeId) throw new Error('原生输入目标已改变');
    await editorRpc({ action: 'focus', editorId: id });
  }
  export async function begin() {
    const id = activeId;
    if (!id) throw new Error('原生输入栏尚未就绪');
    await writes;
    return editorRpc<NativeEditorSnapshot & { submissionId: number }>({
      action: 'begin',
      editorId: id,
    });
  }
  export async function finish(submissionId: number, accepted: boolean) {
    await writes;
    await editorRpc({ action: 'finish', submissionId, accepted });
  }
  $effect(() => {
    const document = documentKey;
    if (!ready) return;
    const id = `${prefix}-${++generation}`;
    activeId = id;
    snapshot = null;
    untrack(() => onSnapshot(null));
    const unsubscribe = subscribeNativeEditor(id, (event) => {
      if (event.type === 'snapshot') apply(event);
      else {
        const action = nativeControlActions(presentation).get(event.actionId);
        if (action) void Promise.resolve().then(action).catch(onError);
        else if (!event.actionId.startsWith('open:') && !event.actionId.startsWith('dismiss:'))
          onError(new Error('原生输入操作已失效'));
      }
    });
    const initial = untrack(() => ({ placeholder, label, presentation: projection }));
    void editorRpc<NativeEditorSnapshot>({ action: 'open', editorId: id, document, ...initial })
      .then(apply)
      .catch(onError);
    return () => {
      if (activeId === id) activeId = null;
      unsubscribe();
      void editorRpc({ action: 'close', editorId: id }).catch(onError);
    };
  });
</script>

{#if reserveSpace}
  <!-- 主会话正文的遮挡占位；副屏整块布局由原生容器管理，不再创建此占位。 -->
  <div aria-hidden="true" data-native-composer style:height={`${snapshot?.height ?? 96}px`}></div>
{/if}
