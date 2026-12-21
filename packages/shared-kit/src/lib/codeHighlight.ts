import hljs from 'highlight.js/lib/core';
import type { LanguageFn } from 'highlight.js';
import bash from 'highlight.js/lib/languages/bash';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import typescript from 'highlight.js/lib/languages/typescript';

type LanguageModule = { default: LanguageFn };

export type CodeHighlightResult =
  | { type: 'highlighted'; html: string; language: string }
  | { type: 'plain'; code: string };

const LANGUAGE_ALIASES = new Map<string, string>([
  ['bash', 'bash'],
  ['sh', 'bash'],
  ['shell', 'bash'],
  ['shellscript', 'bash'],
  ['zsh', 'bash'],
  ['javascript', 'javascript'],
  ['js', 'javascript'],
  ['jsx', 'javascript'],
  ['mjs', 'javascript'],
  ['json', 'json'],
  ['jsonc', 'json'],
  ['typescript', 'typescript'],
  ['ts', 'typescript'],
  ['tsx', 'typescript'],
  ['c', 'c'],
  ['cpp', 'cpp'],
  ['csharp', 'csharp'],
  ['cs', 'csharp'],
  ['css', 'css'],
  ['go', 'go'],
  ['html', 'xml'],
  ['svelte', 'xml'],
  ['xml', 'xml'],
  ['java', 'java'],
  ['kotlin', 'kotlin'],
  ['lua', 'lua'],
  ['markdown', 'markdown'],
  ['md', 'markdown'],
  ['php', 'php'],
  ['python', 'python'],
  ['py', 'python'],
  ['ruby', 'ruby'],
  ['rb', 'ruby'],
  ['rust', 'rust'],
  ['rs', 'rust'],
  ['scss', 'scss'],
  ['sql', 'sql'],
  ['swift', 'swift'],
  ['toml', 'ini'],
  ['yaml', 'yaml'],
  ['yml', 'yaml'],
  ['apache', 'apache'],
  ['htaccess', 'apache'],
  ['arduino', 'arduino'],
  ['cmake', 'cmake'],
  ['clojure', 'clojure'],
  ['clj', 'clojure'],
  ['coffeescript', 'coffeescript'],
  ['coffee', 'coffeescript'],
  ['crystal', 'crystal'],
  ['cr', 'crystal'],
  ['dart', 'dart'],
  ['diff', 'diff'],
  ['patch', 'diff'],
  ['dockerfile', 'dockerfile'],
  ['docker', 'dockerfile'],
  ['elixir', 'elixir'],
  ['ex', 'elixir'],
  ['exs', 'elixir'],
  ['erlang', 'erlang'],
  ['erl', 'erlang'],
  ['fsharp', 'fsharp'],
  ['fs', 'fsharp'],
  ['gradle', 'gradle'],
  ['graphql', 'graphql'],
  ['gql', 'graphql'],
  ['groovy', 'groovy'],
  ['haskell', 'haskell'],
  ['hs', 'haskell'],
  ['http', 'http'],
  ['julia', 'julia'],
  ['jl', 'julia'],
  ['latex', 'latex'],
  ['tex', 'latex'],
  ['less', 'less'],
  ['makefile', 'makefile'],
  ['make', 'makefile'],
  ['matlab', 'matlab'],
  ['nginx', 'nginx'],
  ['nim', 'nim'],
  ['objectivec', 'objectivec'],
  ['objc', 'objectivec'],
  ['m', 'objectivec'],
  ['mm', 'objectivec'],
  ['ocaml', 'ocaml'],
  ['ml', 'ocaml'],
  ['perl', 'perl'],
  ['pl', 'perl'],
  ['powershell', 'powershell'],
  ['ps1', 'powershell'],
  ['protobuf', 'protobuf'],
  ['proto', 'protobuf'],
  ['r', 'r'],
  ['reasonml', 'reasonml'],
  ['re', 'reasonml'],
  ['scala', 'scala'],
  ['vbnet', 'vbnet'],
  ['vb', 'vbnet'],
  ['vim', 'vim'],
  ['wasm', 'wasm'],
  ['wat', 'wasm'],
]);

const LAZY_LANGUAGES = new Map<string, () => Promise<LanguageModule>>([
  ['c', () => import('highlight.js/lib/languages/c')],
  ['cpp', () => import('highlight.js/lib/languages/cpp')],
  ['csharp', () => import('highlight.js/lib/languages/csharp')],
  ['css', () => import('highlight.js/lib/languages/css')],
  ['go', () => import('highlight.js/lib/languages/go')],
  ['xml', () => import('highlight.js/lib/languages/xml')],
  ['java', () => import('highlight.js/lib/languages/java')],
  ['kotlin', () => import('highlight.js/lib/languages/kotlin')],
  ['lua', () => import('highlight.js/lib/languages/lua')],
  ['markdown', () => import('highlight.js/lib/languages/markdown')],
  ['php', () => import('highlight.js/lib/languages/php')],
  ['python', () => import('highlight.js/lib/languages/python')],
  ['ruby', () => import('highlight.js/lib/languages/ruby')],
  ['rust', () => import('highlight.js/lib/languages/rust')],
  ['scss', () => import('highlight.js/lib/languages/scss')],
  ['sql', () => import('highlight.js/lib/languages/sql')],
  ['swift', () => import('highlight.js/lib/languages/swift')],
  ['ini', () => import('highlight.js/lib/languages/ini')],
  ['yaml', () => import('highlight.js/lib/languages/yaml')],
  ['apache', () => import('highlight.js/lib/languages/apache')],
  ['arduino', () => import('highlight.js/lib/languages/arduino')],
  ['cmake', () => import('highlight.js/lib/languages/cmake')],
  ['clojure', () => import('highlight.js/lib/languages/clojure')],
  ['coffeescript', () => import('highlight.js/lib/languages/coffeescript')],
  ['crystal', () => import('highlight.js/lib/languages/crystal')],
  ['dart', () => import('highlight.js/lib/languages/dart')],
  ['diff', () => import('highlight.js/lib/languages/diff')],
  ['dockerfile', () => import('highlight.js/lib/languages/dockerfile')],
  ['elixir', () => import('highlight.js/lib/languages/elixir')],
  ['erlang', () => import('highlight.js/lib/languages/erlang')],
  ['fsharp', () => import('highlight.js/lib/languages/fsharp')],
  ['gradle', () => import('highlight.js/lib/languages/gradle')],
  ['graphql', () => import('highlight.js/lib/languages/graphql')],
  ['groovy', () => import('highlight.js/lib/languages/groovy')],
  ['haskell', () => import('highlight.js/lib/languages/haskell')],
  ['http', () => import('highlight.js/lib/languages/http')],
  ['julia', () => import('highlight.js/lib/languages/julia')],
  ['latex', () => import('highlight.js/lib/languages/latex')],
  ['less', () => import('highlight.js/lib/languages/less')],
  ['makefile', () => import('highlight.js/lib/languages/makefile')],
  ['matlab', () => import('highlight.js/lib/languages/matlab')],
  ['nginx', () => import('highlight.js/lib/languages/nginx')],
  ['nim', () => import('highlight.js/lib/languages/nim')],
  ['objectivec', () => import('highlight.js/lib/languages/objectivec')],
  ['ocaml', () => import('highlight.js/lib/languages/ocaml')],
  ['perl', () => import('highlight.js/lib/languages/perl')],
  ['powershell', () => import('highlight.js/lib/languages/powershell')],
  ['protobuf', () => import('highlight.js/lib/languages/protobuf')],
  ['r', () => import('highlight.js/lib/languages/r')],
  ['reasonml', () => import('highlight.js/lib/languages/reasonml')],
  ['scala', () => import('highlight.js/lib/languages/scala')],
  ['vbnet', () => import('highlight.js/lib/languages/vbnet')],
  ['vim', () => import('highlight.js/lib/languages/vim')],
  ['wasm', () => import('highlight.js/lib/languages/wasm')],
]);

const SPECIAL_FILE_LANGUAGE_HINTS = new Map<string, string>([
  ['.htaccess', 'apache'],
  ['cmakelists.txt', 'cmake'],
  ['dockerfile', 'dockerfile'],
  ['gnumakefile', 'makefile'],
  ['makefile', 'makefile'],
  ['nginx.conf', 'nginx'],
]);

const requestedLanguages = new Set<string>();
const languageListeners = new Set<() => void>();

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('typescript', typescript);

function languageName(languageHint: string | null | undefined): string | undefined {
  const authoredName = languageHint
    ?.trim()
    .match(/^[\w-]+/)?.[0]
    .toLowerCase();
  return authoredName ? LANGUAGE_ALIASES.get(authoredName) : undefined;
}

function ensureLanguage(language: string): boolean {
  if (hljs.getLanguage(language)) return true;
  const load = LAZY_LANGUAGES.get(language);
  if (!load) return false;
  if (!requestedLanguages.has(language)) {
    requestedLanguages.add(language);
    void load().then((module) => {
      hljs.registerLanguage(language, module.default);
      for (const listener of languageListeners) listener();
    });
  }
  return false;
}

/** 监听按需语言完成注册；首次纯文本渲染会在语言可用后更新。 */
export function subscribeCodeHighlightLanguages(listener: () => void): () => void {
  languageListeners.add(listener);
  return () => languageListeners.delete(listener);
}

/** 从文件名提取高亮提示，同时识别没有扩展名的常见构建与配置文件。 */
export function codeLanguageHintFromFileName(fileName: string): string | undefined {
  const baseName = fileName.split(/[\\/]/).pop()?.trim().toLowerCase();
  if (!baseName) return undefined;
  const specialHint = SPECIAL_FILE_LANGUAGE_HINTS.get(baseName);
  if (specialHint) return specialHint;
  const separator = baseName.lastIndexOf('.');
  return separator >= 0 ? baseName.slice(separator + 1) : baseName;
}

/**
 * 使用显式语言高亮代码。缺少语言、未知语言和尚在加载的语言均保持纯文本，
 * 不对 Agent 输出做隐式语言猜测。
 */
export function highlightCode(code: string, languageHint?: string | null): CodeHighlightResult {
  const language = languageName(languageHint);
  if (!language || !ensureLanguage(language)) return { type: 'plain', code };
  try {
    return {
      type: 'highlighted',
      html: hljs.highlight(code, { language, ignoreIllegals: true }).value,
      language,
    };
  } catch {
    return { type: 'plain', code };
  }
}
