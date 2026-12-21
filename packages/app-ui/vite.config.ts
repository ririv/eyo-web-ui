import { defaultClientConditions, defaultServerConditions, defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { workspaceParaglide } from '../../build/workspaceParaglide';
import { fileURLToPath, URL } from 'node:url';
import { responsiveTheme } from '@ririv/shared-kit/responsive-theme';
import { startupTraceRelay } from './build/startupTraceRelay';
import { nativePaletteAsset } from './build/nativePaletteAsset';
import { webLicenseAsset } from './build/licenses/web';
import { betterOfficeCanvas } from './build/betterOfficeCanvas';
import { betterOfficePreviewFonts } from './build/betterOfficeFonts';
import { previewDownloadMock } from './build/previewDownloadMock';
import { BuildFeature, resolveBuildFeatures, resolveDevBuildFeatures, type EnabledFeatures } from './src/lib/buildFeatures';
import { publicAssetsWithout } from './build/publicAssets';

const appConfig = (command: 'build' | 'serve', features: EnabledFeatures) => ({
  base: './',
  define: {
    // 开发服务器保留常用调试功能，插件包市场也需要显式开启。
    __EYO_BUILD_FEATURES__: JSON.stringify(features),
  },
  optimizeDeps: {
    // 提前打包按需加载的绘图库，避免首次打开画板时重载页面。
    include: [
      'perfect-freehand',
      'konva/lib/Stage',
      'konva/lib/Layer',
      'konva/lib/Group',
      ...['Arrow', 'Ellipse', 'Line', 'Path', 'Rect', 'Text'].map(
        (shape) => 'konva/lib/shapes/' + shape,
      ),
    ],
    // 保留 WASM 和字体资源相对于发布包的地址，不让开发预构建重写这些模块的位置。
    exclude: ['@betteroffice/docx', '@betteroffice/docx/yrs', '@betteroffice/xlsx', '@betteroffice/pptx',
      '@betteroffice/fonts', '@betteroffice/fonts-latin', '@betteroffice/fonts-cjk'],
  },
  resolve: {
    // 工作区内的 @ririv 包直接使用源码，不依赖预先打包的 dist。
    conditions: ['@ririv/source', ...defaultClientConditions],
    alias: {
      $lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
    },
  },
  ssr: {
    resolve: {
      conditions: ['@ririv/source', ...defaultServerConditions],
    },
  },
  worker: { plugins: () => [betterOfficePreviewFonts()] },
  plugins: [
    startupTraceRelay(),
    nativePaletteAsset(),
    webLicenseAsset(),
    betterOfficeCanvas(),
    betterOfficePreviewFonts(),
    previewDownloadMock(),
    !features.includes(BuildFeature.ComposerPet) && publicAssetsWithout(['composer-pet']),
    // 所有运行时消费的翻译都进入本实例目录，包含共享组件包的翻译。
    workspaceParaglide(command, ['app-ui', 'agent-ui', 'plugin-file-preview', 'plugin-image-preview']),
    svelte(),
    // 先注入共享断点，再让 Tailwind 编译响应式变体；开发与生产共用同一顺序。
    responsiveTheme(fileURLToPath(new URL('./src/app.css', import.meta.url))),
    tailwindcss(),
  ],
  server: {
    host: true, // Listen on all local IPs (0.0.0.0)
    port: 5173,
    strictPort: true,
  },
});

export default defineConfig(({ command, mode, isPreview }) => {
  const requestedFeatures = process.env.EYO_BUILD_FEATURES;
  if (command === 'serve' && !isPreview) {
    return appConfig(command, resolveDevBuildFeatures(requestedFeatures));
  }

  const features = resolveBuildFeatures(requestedFeatures);
  // 这里使用 Codex App Server 自带的认证。已有本地或开源应用可继续使用，商业或托管服务不可使用。
  // https://learn.chatgpt.com/docs/app-server#auth-endpoints
  if (command === 'build' && mode === 'local-app') {
    return appConfig(command, [...new Set([BuildFeature.ChatGptLogin, ...features])]);
  }
  return appConfig(command, features);
});
