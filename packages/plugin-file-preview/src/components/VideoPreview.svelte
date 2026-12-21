<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import Plyr from 'plyr';
  import 'plyr/dist/plyr.css';
  import plyrIconUrl from '../../../../node_modules/plyr/dist/plyr.svg?url';

  let {
    url,
  }: {
    url: string;
  } = $props();

  let videoElement = $state<HTMLVideoElement | null>(null);
  let player: Plyr | null = null;

  function initPlayer() {
    if (!videoElement) return;

    player = new Plyr(videoElement, {
      // Android WebView 下外链加载 plyr.svg 经常失败，图标需要随包提供本地资源。
      iconUrl: plyrIconUrl,
      controls: [
        'play-large',
        'play',
        'progress',
        'current-time',
        'mute',
        'volume',
        'settings',
        /**
         * 【关于画中画 (PiP) 的技术说明】：
         * 现状：在桌面浏览器中，pip 按钮能正常工作并弹出独立视频窗口。
         * Android 限制：Android WebView 内部的内核并未原生实现标准的 Web PiP API。
         * 局限原因：在 Android 系统中，PiP 是针对整个 Activity 的。若要实现类似效果，
         *    需通过 Bridge 调用原生 enterPictureInPictureMode，并配合 CSS 隐藏所有非视频 UI。
         * 结论：目前仅作为桌面端功能的保留，Android 端默认会因为 API 不可用而自动隐藏此按钮。
         */
        'pip', // 移回到右侧功能区
        'fullscreen',
      ],
      settings: ['speed', 'loop'],

      speed: {
        selected: 1,
        options: [0.5, 0.75, 1, 1.25, 1.5, 2],
      },
      keyboard: { focused: true, global: false },
      tooltips: { controls: true, seek: true },
      clickToPlay: true,
    });
  }

  onMount(() => {
    initPlayer();
  });

  onDestroy(() => {
    if (player) {
      player.destroy();
    }
  });

  $effect(() => {
    if (player && url) {
      player.source = {
        type: 'video',
        sources: [
          {
            src: url,
            type: url.endsWith('.webm') ? 'video/webm' : 'video/mp4',
          },
        ],
      };
    }
  });
</script>

<div
  class="video-container group relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border border-border-primary bg-black shadow-2xl"
>
  <!--
    该组件用于预览用户任意上传的视频文件，
    在大多数情况下无法获取对应的字幕轨道（vtt），强制要求会导致无法渲染。
  -->
  <video bind:this={videoElement} playsinline class="h-full w-full"></video>
</div>

<style>
  :global(.video-container) {
    --plyr-color-main: var(--color-accent);
    --plyr-video-background: #000;
    --plyr-menu-background: rgba(26, 26, 26, 0.95);
    --plyr-menu-radius: 12px;
    --plyr-control-radius: 8px;
  }

  .video-container {
    max-height: calc(100vh - 120px);
    aspect-ratio: 16 / 9;
  }

  :global(.video-container .plyr) {
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }

  :global(.plyr--fullscreen-active) {
    border-radius: 0 !important;
  }
</style>
