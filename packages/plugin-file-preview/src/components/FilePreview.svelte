<script lang="ts">
  import { onMount } from 'svelte';
  import { AppPluginServiceKey, type AppContributionService, type FilePreviewRequest, type ImagePreviewContribution, type PreviewContribution } from '@ririv/app-plugin-runtime';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';
  import * as m from '../paraglide/messages.js';
  import { isOfficeFormat, previewFormat } from '../previewFormat';
  import CodePreview from './CodePreview.svelte';
  import CsvPreview from './CsvPreview.svelte';
  import HtmlPreview from './HtmlPreview.svelte';
  import MarkdownPreview from './MarkdownPreview.svelte';
  import PdfPreview from './PdfPreview.svelte';
  import VideoPreview from './VideoPreview.svelte';

  let { request, contributions, imageView }: {
    request: FilePreviewRequest;
    contributions?: Pick<AppContributionService, 'getPreview' | 'subscribe'>;
    imageView?: ImagePreviewContribution['View'];
  } = $props();
  const format = $derived(previewFormat(request));
  const { file, fileName, text, onNavigate } = $derived(request);
  let office = $state.raw<PreviewContribution>();
  let registeredImageView = $state.raw<ImagePreviewContribution['View']>();
  const ImagePreview = $derived(contributions ? registeredImageView : imageView);
  onMount(() => {
    const registry = contributions;
    if (!registry) return;
    const sync = () => {
      office = registry.getPreview(AppPluginServiceKey.Office);
      registeredImageView = registry.getPreview(AppPluginServiceKey.ImagePreview)?.View;
    };
    sync();
    return registry.subscribe(sync);
  });
</script>

<div class="selectable-content h-full w-full overflow-hidden">
  {#if format === 'pdf'}
    <PdfPreview url={file.url} title={file.displayName} />
  {:else if isOfficeFormat(format)}
    {#if office}
      <PluginRenderer renderer={office.renderer} renderProps={request} className="h-full w-full" />
    {:else}
      <p class="p-6 text-center text-sm text-text-secondary">{m.office_preview_disabled()}</p>
    {/if}
  {:else if format === 'image'}
    {#if ImagePreview}
      <ImagePreview src={file.url} alt={file.displayName} presentation={{ type: 'inline' }} />
    {:else}
      <p class="p-6 text-center text-sm text-text-secondary">{m.image_preview_disabled()}</p>
    {/if}
  {:else if format === 'svg'}
    <div class="flex h-full items-center justify-center overflow-auto bg-white p-8">
      <!-- 作为图片加载，SVG 不进入宿主 DOM。 -->
      <img class="max-h-full max-w-full object-contain" src={file.url} alt={file.displayName} />
    </div>
  {:else if format === 'video'}
    <VideoPreview url={file.url} />
  {:else if format === 'audio'}
    <div class="flex h-full items-center justify-center px-8">
      <audio src={file.url} controls class="w-full max-w-3xl"></audio>
    </div>
  {:else if format === 'html' && text !== null}
    <HtmlPreview content={text} baseUrl={file.url} {onNavigate} />
  {:else if format === 'markdown' && text !== null}
    <MarkdownPreview content={text} baseUrl={file.url || 'about:blank'} {onNavigate} />
  {:else if (format === 'csv' || format === 'tsv') && text !== null}
    <CsvPreview rawContent={text} isTsv={format === 'tsv'} />
  {:else if format === 'code' && text !== null}
    <CodePreview code={text} {fileName} />
  {:else}
    <p class="flex h-full items-center justify-center p-8 text-center text-text-muted">{m.git_preview_unsupported()}</p>
  {/if}
</div>
