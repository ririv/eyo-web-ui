import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [svelte(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    lib: {
      entry: './index.ts',
      name: 'SharedKitSvelte',
      fileName: 'shared-kit-svelte',
    },
    rollupOptions: {
      external: ['svelte', '@lucide/svelte', '@ririv/shared-kit'],
      output: {
        globals: {
          svelte: 'Svelte',
          '@ririv/shared-kit': 'SharedKit',
        },
      },
    },
  },
});
