import { createEditor, type CreateEditorArgs } from 'lexical';
import { safeErrorKind } from '@ririv/shared-kit';
import { QuoteNode, registerRichText } from '@lexical/rich-text';
import { $dfs } from '@lexical/utils';
import * as Lexical from 'lexical';
import {
  DecoratorNode,
  type NodeKey,
  type SerializedLexicalNode,
  type DOMConversionMap,
  type DOMConversionOutput,
  type DOMExportOutput,
} from 'lexical';
import { createTagHTML } from '../components/controls/Tag.svelte';

type ResourceMentionData = {
  label: string;
  mentionType: 'file' | 'skill';
  name: string;
  path: string;
  displayName: string;
  iconSrc?: string | null;
  brandColor?: string | null;
};

export type ConversationMentionData = {
  mentionType: 'conversation';
  displayName: string;
  href: string;
};

export type MentionData = ResourceMentionData | ConversationMentionData;
export type SerializedMentionNode = SerializedLexicalNode & MentionData;
const MENTION_CONTAINER_CLASS = 'lexical-mention-container';

export function createMentionNode(data: MentionData): MentionNode {
  return new MentionNode(data);
}

export function isMentionNode(node: Lexical.LexicalNode | null | undefined): node is MentionNode {
  return node instanceof MentionNode;
}

/**
 * 输入框中的文件、技能和会话链接胶囊。
 *
 * 必须是行内 DecoratorNode 而不是 contenteditable=false 的 TextNode：
 * TextNode 会让光标停在胶囊内部的文本偏移上，浏览器无法在不可编辑区域绘制光标；
 * DecoratorNode 的光标始终落在父段落的子节点边界，且 Lexical 会在段落以胶囊结尾时补上可放置光标的换行占位。
 */
export class MentionNode extends DecoratorNode<null> {
  __data: MentionData;

  static getType(): string {
    return 'mention';
  }

  static clone(node: MentionNode): MentionNode {
    return new MentionNode(node.__data, node.__key);
  }

  static importJSON(serializedNode: SerializedMentionNode): MentionNode {
    if (serializedNode.mentionType === 'conversation') {
      return createMentionNode({
        mentionType: 'conversation',
        displayName: serializedNode.displayName,
        href: serializedNode.href,
      });
    }
    return createMentionNode({
      label: serializedNode.label,
      mentionType: serializedNode.mentionType,
      name: serializedNode.name,
      path: serializedNode.path,
      displayName: serializedNode.displayName,
      iconSrc: serializedNode.iconSrc,
      brandColor: serializedNode.brandColor,
    });
  }

  static importDOM(): DOMConversionMap | null {
    return {
      span: (domNode: HTMLElement) => {
        if (domNode.hasAttribute('data-tag-label')) {
          return {
            conversion: convertMentionElement,
            priority: 1,
          };
        }
        return null;
      },
    };
  }

  constructor(data: MentionData, key?: NodeKey) {
    super(key);
    this.__data = data;
  }

  exportJSON(): SerializedMentionNode {
    return {
      ...super.exportJSON(),
      type: 'mention',
      version: 1,
      ...this.__data,
    };
  }

  getMentionData() {
    return this.getLatest().__data;
  }

  /** 会话胶囊的标题只用于显示，发送与复制仍使用深度链接。 */
  getTextContent(): string {
    const data = this.getLatest().__data;
    return data.mentionType === 'conversation' ? data.href : data.displayName;
  }

  isInline(): true {
    return true;
  }

  /** 方向键直接越过胶囊，不先进入“选中胶囊”的中间态。 */
  isKeyboardSelectable(): boolean {
    return false;
  }

  createDOM(): HTMLElement {
    const dom = document.createElement('span');
    // inline-block 让胶囊成为原子盒子：光标画在胶囊外缘，而不是内层文字末尾的内边距里。
    dom.className = `${MENTION_CONTAINER_CLASS} inline-block max-w-full align-baseline`;
    const data = this.__data;
    const options = data.mentionType === 'conversation'
      ? undefined
      : { iconSrc: data.iconSrc };
    dom.innerHTML = createTagHTML(data.displayName, data.mentionType, options);
    return dom;
  }

  updateDOM(): boolean {
    return false;
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement('span');
    if (this.__data.mentionType === 'conversation') {
      element.textContent = this.__data.href;
      return { element };
    }
    element.setAttribute('data-tag-label', this.__data.label);
    element.setAttribute('data-tag-type', this.__data.mentionType);
    element.setAttribute('data-tag-name', this.__data.name);
    element.setAttribute('data-tag-path', this.__data.path);
    element.setAttribute('data-tag-display-name', this.__data.displayName);
    if (this.__data.iconSrc) element.setAttribute('data-tag-icon-src', this.__data.iconSrc);
    if (this.__data.brandColor)
      element.setAttribute('data-tag-brand-color', this.__data.brandColor);
    element.textContent = this.__data.displayName;
    return { element };
  }

  decorate(): null {
    return null;
  }
}

/** 按文档顺序读取全部胶囊数据；必须在 Lexical 读写上下文中调用（Svelte 禁止导入 `$` 前缀名称，故不加前缀）。 */
export function getMentionDataList(root: Lexical.ElementNode): MentionData[] {
  return $dfs(root)
    .map(({ node }) => node)
    .filter(isMentionNode)
    .map((node) => node.getMentionData());
}

export type MentionDeleteDirection = 'backward' | 'forward';

/** 删除折叠选区相邻的原子 Mention，并把光标留在原来的位置。 */
export function $deleteAdjacentMention(direction: MentionDeleteDirection) {
  const selection = Lexical.$getSelection();
  if (Lexical.$isNodeSelection(selection)) {
    const mentions = selection.getNodes().filter(isMentionNode);
    if (mentions.length === 0) return false;
    const [first] = mentions;
    const parent = first.getParent();
    const index = first.getIndexWithinParent();
    for (const mention of mentions) mention.remove();
    if (Lexical.$isElementNode(parent)) parent.select(index, index);
    return true;
  }
  if (!Lexical.$isRangeSelection(selection) || !selection.isCollapsed()) return false;

  const anchor = selection.anchor;
  const anchorNode = anchor.getNode();
  let adjacentNode: Lexical.LexicalNode | null = null;

  if (anchor.type === 'element' && Lexical.$isElementNode(anchorNode)) {
    adjacentNode = anchorNode.getChildAtIndex(
      direction === 'backward' ? anchor.offset - 1 : anchor.offset,
    );
  } else if (Lexical.$isTextNode(anchorNode)) {
    if (direction === 'backward' && anchor.offset === 0) {
      adjacentNode = anchorNode.getPreviousSibling();
    } else if (direction === 'forward' && anchor.offset === anchorNode.getTextContentSize()) {
      adjacentNode = anchorNode.getNextSibling();
    }
  }

  if (!isMentionNode(adjacentNode)) return false;
  const parent = adjacentNode.getParent();
  const index = adjacentNode.getIndexWithinParent();
  adjacentNode.remove();
  if (anchor.type === 'element' && Lexical.$isElementNode(parent)) parent.select(index, index);
  return true;
}

function mentionElementAt(node: Node) {
  return (node instanceof Element ? node : node.parentElement)?.closest(`.${MENTION_CONTAINER_CLASS}`);
}

export function isMentionElement(node: Node | null | undefined): node is Element {
  return node instanceof Element && node.classList.contains(MENTION_CONTAINER_CLASS);
}

/** 安装原子 Mention 的退格和向前删除行为。 */
export function installMentionDeletion(editor: Lexical.LexicalEditor, root: HTMLElement) {
  const unregisterKeys = (
    [
      [Lexical.KEY_BACKSPACE_COMMAND, 'backward'],
      [Lexical.KEY_DELETE_COMMAND, 'forward'],
    ] as const
  ).map(([command, direction]) =>
    editor.registerCommand(
      command,
      (event) => {
        if (editor.isComposing()) return false;
        if (!$deleteAdjacentMention(direction)) return false;
        event.preventDefault();
        return true;
      },
      Lexical.COMMAND_PRIORITY_HIGH,
    ),
  );
  // 软键盘可能不产生可识别的 Backspace 键，正常的胶囊边界由 Lexical 转成字符删除命令。
  const unregisterCharacter = editor.registerCommand(
    Lexical.DELETE_CHARACTER_COMMAND,
    (isBackward) => $deleteAdjacentMention(isBackward ? 'backward' : 'forward'),
    Lexical.COMMAND_PRIORITY_HIGH,
  );

  function onBeforeInput(event: InputEvent) {
    if (event.defaultPrevented || !event.cancelable || event.isComposing || editor.isComposing() ||
      (event.inputType !== 'deleteContentBackward' && event.inputType !== 'deleteContentForward')) return;
    const [range] = event.getTargetRanges?.() ?? [];
    if (!range || range.collapsed) return;
    const element = mentionElementAt(range.startContainer);
    if (!element || !root.contains(element) || element !== mentionElementAt(range.endContainer)) return;

    // Android 输入法可能把胶囊后的光标临时移进不可编辑标签，并要求删除标签内的一个字。
    // 这种范围只代表同一个原子胶囊；跨胶囊或普通文本的范围仍交给编辑器原有删除行为。
    editor.update(() => {
      const mention = Lexical.$getNearestNodeFromDOMNode(element);
      if (!isMentionNode(mention)) return;
      const parent = mention.getParentOrThrow();
      const index = mention.getIndexWithinParent();
      event.preventDefault();
      event.stopImmediatePropagation();
      mention.remove();
      parent.select(index, index);
    }, { discrete: true });
  }

  root.addEventListener('beforeinput', onBeforeInput, true);
  return () => {
    root.removeEventListener('beforeinput', onBeforeInput, true);
    unregisterCharacter();
    for (const unregister of unregisterKeys) unregister();
  };
}

function isMentionLastOnVisualLine(editor: Lexical.LexicalEditor, mention: MentionNode) {
  const next = mention.getNextSibling();
  if (!next) return true;
  const mentionElement = editor.getElementByKey(mention.getKey());
  const nextElement = editor.getElementByKey(next.getKey());
  if (!mentionElement || !nextElement) return false;
  return (
    nextElement.getBoundingClientRect().top >= mentionElement.getBoundingClientRect().bottom - 1
  );
}

/** 选区焦点停在“本行最后一个胶囊”之前时，移到胶囊之后；返回是否做了修正。 */
export function $moveFocusPastLineEndMention(editor: Lexical.LexicalEditor, extend: boolean) {
  const selection = Lexical.$getSelection();
  if (!Lexical.$isRangeSelection(selection) || selection.focus.type !== 'element') return false;
  const element = selection.focus.getNode();
  if (!Lexical.$isElementNode(element)) return false;
  const mention = element.getChildAtIndex(selection.focus.offset);
  if (!isMentionNode(mention) || !isMentionLastOnVisualLine(editor, mention)) return false;
  const offset = selection.focus.offset + 1;
  selection.focus.set(element.getKey(), offset, 'element');
  if (!extend) selection.anchor.set(element.getKey(), offset, 'element');
  return true;
}

/**
 * Chrome 的原生行尾移动无法把光标放到“行末不可编辑元素”与换行占位之间，会退回到最后一个胶囊之前。
 * 原生行尾移动不会合法地停在本行最后一个胶囊之前，因此在原生移动完成后把焦点挪到胶囊之后。
 */
export function installMentionLineEndCaret(editor: Lexical.LexicalEditor) {
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  const unregister = editor.registerCommand(
    Lexical.KEY_DOWN_COMMAND,
    (event) => {
      const isLineEnd =
        (event.key === 'End' && !event.ctrlKey && !event.metaKey) ||
        (Lexical.IS_APPLE && event.key === 'ArrowRight' && event.metaKey);
      if (!isLineEnd || editor.isComposing()) return false;
      const extend = event.shiftKey;
      if (pendingTimer !== null) clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        editor.update(() => {
          $moveFocusPastLineEndMention(editor, extend);
        });
      });
      return false;
    },
    Lexical.COMMAND_PRIORITY_HIGH,
  );

  return () => {
    if (pendingTimer !== null) clearTimeout(pendingTimer);
    unregister();
  };
}

function convertMentionElement(domNode: HTMLElement): DOMConversionOutput {
  // 剪贴板 HTML 只有携带完整业务标识时才能恢复为胶囊，残缺节点按普通内容处理。
  const mentionType = domNode.getAttribute('data-tag-type');
  const label = domNode.getAttribute('data-tag-label');
  const name = domNode.getAttribute('data-tag-name');
  const path = domNode.getAttribute('data-tag-path');
  const displayName = domNode.getAttribute('data-tag-display-name');
  if (
    (mentionType !== 'file' && mentionType !== 'skill') ||
    !label ||
    !name ||
    !path ||
    !displayName
  ) {
    return { node: null };
  }

  return {
    node: createMentionNode({
      label,
      mentionType,
      name,
      path,
      displayName,
      iconSrc: domNode.getAttribute('data-tag-icon-src'),
      brandColor: domNode.getAttribute('data-tag-brand-color'),
    }),
  };
}

export function initLexical(rootElement: HTMLElement, onUpdate: (isEmpty: boolean) => void) {
  const config: CreateEditorArgs = {
    namespace: 'InputArea',
    theme: {
      paragraph: 'm-0',
      quote: 'composer-quote',
      text: {
        bold: 'font-bold',
        italic: 'italic',
      },
    },
    nodes: [MentionNode, QuoteNode],
    onError: (error: Error) => {
      console.error('[Lexical] Error:', safeErrorKind(error));
    },
  };

  const editor = createEditor(config);
  editor.setRootElement(rootElement);

  // 编辑能力
  registerRichText(editor);

  // 内容状态同步
  editor.registerUpdateListener(({ editorState }) => {
    editorState.read(() => {
      const root = Lexical.$getRoot();
      const isEmpty = root.getTextContent().trim().length === 0;
      onUpdate(isEmpty);
    });
  });

  return editor;
}

/**
 * 让当前 Lexical 选区始终位于输入框滚动区域内，且不允许 Lexical 滚动页面级可视视口。
 */
export function installContainedSelectionScroll(
  editor: Lexical.LexicalEditor,
  rootElement: HTMLElement,
  scrollElement: HTMLElement,
) {
  let pendingFrame: number | null = null;

  const addSkipScrollTag = () => {
    Lexical.$addUpdateTag(Lexical.SKIP_SCROLL_INTO_VIEW_TAG);
  };

  const unregisterRootTransform = editor.registerNodeTransform(Lexical.RootNode, addSkipScrollTag);
  const unregisterSelectionCommand = editor.registerCommand(
    Lexical.SELECTION_CHANGE_COMMAND,
    () => {
      addSkipScrollTag();
      return false;
    },
    Lexical.COMMAND_PRIORITY_CRITICAL,
  );
  const unregisterUpdate = editor.registerUpdateListener(() => {
    if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = null;
      const selection = rootElement.ownerDocument.getSelection();
      if (!selection || selection.rangeCount === 0 || !rootElement.contains(selection.anchorNode)) {
        return;
      }

      const range = selection.getRangeAt(0);
      const rangeRects = range.getClientRects();
      const selectionRect =
        rangeRects.length > 0 ? rangeRects[rangeRects.length - 1] : range.getBoundingClientRect();
      const scrollRect = scrollElement.getBoundingClientRect();
      const inset = 4;

      if (selectionRect.top < scrollRect.top + inset) {
        scrollElement.scrollTop -= scrollRect.top + inset - selectionRect.top;
      } else if (selectionRect.bottom > scrollRect.bottom - inset) {
        scrollElement.scrollTop += selectionRect.bottom - (scrollRect.bottom - inset);
      }
    });
  });

  return () => {
    if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
    unregisterUpdate();
    unregisterSelectionCommand();
    unregisterRootTransform();
  };
}
