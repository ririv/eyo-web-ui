import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default [
  ...svelte.configs['flat/recommended'],
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    plugins: {
      '@typescript-eslint': ts.plugin,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        parser: ts.parser,
      },
    },
    rules: {
      // Svelte 5 特有建议
      'svelte/no-at-html-tags': 'off',
      'svelte/no-inner-declarations': 'error',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    ignores: [
      '**/build/',
      '**/.svelte-kit/',
      '**/.svelte-check/',
      '**/dist/',
      '**/node_modules/',
      '**/paraglide/',
      '**/.git/',
      'temp/',
    ],
  },
];
