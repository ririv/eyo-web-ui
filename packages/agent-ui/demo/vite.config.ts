import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { workspaceParaglide } from '../../../build/workspaceParaglide';
import { fileURLToPath } from 'node:url';
import { responsiveTheme } from '@ririv/shared-kit/responsive-theme';

// 从 agent-ui 包目录运行：npm run demo。路径均相对包目录。
export default defineConfig(({ command }) => ({
  root: 'demo',
  plugins: [
    workspaceParaglide(command, ['agent-ui', 'plugin-image-preview']),
    svelte(),
    // 演示页也必须使用与宿主相同的断点和编译顺序。
    responsiveTheme(fileURLToPath(new URL('./demo.css', import.meta.url))),
    tailwindcss(),
  ],
  server: { host: true, port: 5180 },
}));
