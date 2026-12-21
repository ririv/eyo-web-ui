import { getContext, setContext, type Component, type Snippet } from 'svelte';
import type { ImagePreviewProps } from '@ririv/shared-kit';
import type { WebSearchCallDetails } from './model/items.js';

export type ToolArgumentsSheet = Component<{
  isOpen: boolean;
  label: string;
  onClose: () => void;
  onAfterClose?: () => void;
  actions?: Snippet;
  children: Snippet;
}>;

/** 由宿主识别应用内链接并提供标签，Markdown 只负责排版与派发点击。 */
export type MarkdownReferenceLinks = Readonly<{
  findInText(text: string): ReadonlyArray<{ start: number; href: string }>;
  matches(href: string): boolean;
  Label: Component<{ href: string; linkLabel?: string }>;
}>;

export type MarkdownTermRange = Readonly<{ start: number; end: number }>;
export type MarkdownTermInput = Readonly<{ text: string; complete: boolean }>;
export type MarkdownTermResult = Readonly<{ settled: number; ranges: readonly MarkdownTermRange[] }>;
export type SelectedTextLookupRequest = Readonly<{ type: 'selection'; term: string; anchor: Range }>;
export type MarkdownTermRequest =
  | Readonly<{ type: 'matched'; term: string; sources: readonly string[]; anchor: HTMLElement }>
  | SelectedTextLookupRequest;

/** Chat prose lookup on the device; it never rewrites the Markdown source. */
export type MarkdownTermLookup = Readonly<{
  sources: () => readonly string[];
  match: (sources: readonly string[], texts: readonly MarkdownTermInput[], signal: AbortSignal) =>
    Promise<readonly MarkdownTermResult[]>;
  open: (request: MarkdownTermRequest) => void;
}>;

/** Coordinates are CSS pixels relative to the Web viewport. */
export type SystemTextSelectionToolbar = Readonly<{
  selectionPaint?: 'range-rects';
  menuAnchor?: 'range-and-handles';
  show(selectionId: string, text: string, bounds: DOMRectReadOnly, viewportWidth: number, quoteLabel: string | null, copyLabel: string, lookupLabel?: string): Promise<void>;
  hide(selectionId: string): Promise<void>;
  onFinish(selectionId: string, finish: (result: 'dismissed' | 'quote' | 'lookup') => void): () => void;
}>;

type ConversationThreadScope = Readonly<{ threadId: string }>;
export type McpToolIconScope = ConversationThreadScope;
export type McpToolIconServer = Readonly<{ name: string; environmentId: string | null }>;

/**
 * 组件库需要宿主完成的能力。组件只表达意图，打开链接、读取本地文件和代码主题都由宿主决定。
 */
export type AgentUiHost = Readonly<{
  openExternalUrl(url: string): void | Promise<void>;
  openMarkdownFileLink?: (scope: ConversationThreadScope, href: string) => boolean;
  markdownReferenceLinks?: MarkdownReferenceLinks;
  markdownTermLookup?: MarkdownTermLookup;
  lookupSelectedText?: (request: SelectedTextLookupRequest) => void;
  conversationHref?: (threadId: string) => string;
  systemTextSelectionToolbar?: SystemTextSelectionToolbar;
  /** 宿主在窄布局下提供抽屉；不提供时使用居中对话框。 */
  toolArgumentsSheet?: () => ToolArgumentsSheet | undefined;
  /** 按 HTTPS 站点来源读取装饰性图标；不提供时仅显示通用图标。 */
  loadSiteIcon?: (origin: string) => Promise<SiteIcon>;
  readWebSearchCall?: (threadId: string, callId: string) => Promise<WebSearchCallDetails | null>;
  loadMcpToolIcon?: (scope: McpToolIconScope, server: McpToolIconServer) => Promise<string | null>;
  /** 把 agent 产出的本地文件路径解析成可在页面中加载的 URL。 */
  localFileUrl(path: string): Promise<{ url: string }>;
  imagePreview?: () => Component<ImagePreviewProps> | undefined;
  /** 读取交互式 HTML 预览内容；不提供时只展示代码。 */
  readInteractivePreview?: (path: string, signal: AbortSignal) => Promise<string>;
}>;

export type SiteIcon =
  | Readonly<{ status: 'available'; dataUrl: string }>
  | Readonly<{ status: 'unavailable' }>;

const AGENT_UI_HOST = Symbol('agent-ui-host');
const CONVERSATION_THREAD_SCOPE = Symbol('conversation-thread-scope');
const MESSAGE_QUOTE = Symbol('message-quote');
type GetMessageQuote = () => ((text: string) => void) | undefined;

export function setMessageQuote(getHandler: GetMessageQuote): void {
  setContext(MESSAGE_QUOTE, getHandler);
}

export function useMessageQuote(): GetMessageQuote | undefined {
  return getContext<GetMessageQuote | undefined>(MESSAGE_QUOTE);
}

export function setAgentUiHost(host: AgentUiHost): void {
  setContext(AGENT_UI_HOST, host);
}

export function useAgentUiHost(): AgentUiHost {
  const host = getContext<AgentUiHost | undefined>(AGENT_UI_HOST);
  if (!host) throw new Error('agent-ui 宿主上下文不存在，请先调用 setAgentUiHost');
  return host;
}

export function useToolArgumentsSheet(): NonNullable<AgentUiHost['toolArgumentsSheet']> {
  const host = getContext<AgentUiHost | undefined>(AGENT_UI_HOST);
  return () => host?.toolArgumentsSheet?.();
}

export function useImagePreview(): NonNullable<AgentUiHost['imagePreview']> {
  const host = getContext<AgentUiHost | undefined>(AGENT_UI_HOST);
  return () => host?.imagePreview?.();
}

export function provideConversationThreadScope(read: () => ConversationThreadScope): void {
  setContext(CONVERSATION_THREAD_SCOPE, read);
}

export function useConversationThreadScope(): (() => ConversationThreadScope) | undefined {
  return getContext(CONVERSATION_THREAD_SCOPE);
}

export function useMcpToolIcon() {
  const readScope = useConversationThreadScope();
  const host = getContext<AgentUiHost | undefined>(AGENT_UI_HOST);
  return (server: McpToolIconServer) => {
    const scope = readScope?.();
    return scope ? host?.loadMcpToolIcon?.(scope, server) : undefined;
  };
}

export function useAgentEventThread() {
  const readScope = useConversationThreadScope();
  return () => readScope?.().threadId;
}

/** 供 mount() 等无法在组件内调用 setContext 的场景使用。 */
export function agentUiHostContext(host: AgentUiHost): Map<symbol, AgentUiHost> {
  return new Map([[AGENT_UI_HOST, host]]);
}
