<script lang="ts" generics="Props">
  import type { UiDispose, UiRenderer } from '../types';
  import { safeErrorKind } from '@ririv/shared-kit';

  let {
    renderer,
    renderProps,
    tag = 'div',
    className = '',
  }: {
    renderer: UiRenderer<Props>;
    renderProps: Readonly<Props>;
    tag?: 'div' | 'span';
    className?: string;
  } = $props();

  let container = $state<HTMLElement>();

  $effect(() => {
    if (!container) return;

    const abortController = new AbortController();
    let disposed = false;
    let dispose: UiDispose | undefined;

    const reportMountError = (error: unknown) => {
      console.error('插件界面挂载失败', safeErrorKind(error));
    };
    try {
      const mountResult = renderer.mount(container, renderProps, {
        signal: abortController.signal,
      });
      void Promise.resolve(mountResult)
        .then((mountedDispose) => {
          if (!mountedDispose) return;
          if (disposed) {
            void mountedDispose();
            return;
          }
          dispose = mountedDispose;
        })
        .catch(reportMountError);
    } catch (error) {
      reportMountError(error);
    }

    return () => {
      disposed = true;
      abortController.abort();
      void dispose?.();
    };
  });
</script>

<svelte:element this={tag} bind:this={container} class={className}></svelte:element>
