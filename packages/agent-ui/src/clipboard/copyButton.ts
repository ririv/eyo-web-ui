import { createMorph, type Morph } from 'morphicons/dom';
import { CHECK_ICON_PATH, COPY_ICON_PATH, SVG_COPY } from './copyIcons.js';
import { safeErrorKind, writeClipboardText } from '@ririv/shared-kit';
import * as m from '../paraglide/messages.js';

const COPY_ICON_SPRING = { stiffness: 1200, damping: 70 };

/**
 * 可复用复制按钮 Web Component。
 * 针对高频流式更新场景做了性能和稳定性优化。
 */
export function registerCopyButton() {
  if (typeof customElements === 'undefined' || customElements.get('copy-button')) return;
  customElements.define(
    'copy-button',
    class extends HTMLElement {
      selectionRoot: HTMLElement | undefined = undefined;
      private _code = '';
      private _btn: HTMLButtonElement | null = null;
      private _path: SVGPathElement | null = null;
      private _isCopied = false;
      private _morph: Morph | undefined;
      private _resetTimer: ReturnType<typeof setTimeout> | undefined;

      constructor() {
        super();
        this.attachShadow({ mode: 'open', delegatesFocus: true });
        this.render();
      }

      focus(options?: FocusOptions) {
        // 模态层的焦点循环直接聚焦宿主，交互仍由内部原生按钮处理。
        this._btn?.focus(options);
      }

      static get observedAttributes() {
        return ['content', 'title'];
      }

      disconnectedCallback() {
        if (this._resetTimer !== undefined) clearTimeout(this._resetTimer);
        this._resetTimer = undefined;
        this._morph?.destroy();
        this._morph = undefined;
        this._isCopied = false;
        this._btn?.classList.remove('copied');
        this._path?.setAttribute('d', COPY_ICON_PATH);
      }

      attributeChangedCallback(name: string, _oldVal: string | null, newVal: string | null) {
        if (name === 'content') {
          this._code = newVal === null ? '' : decodeURIComponent(newVal);
        }
        if (name === 'title') {
          this._btn?.setAttribute('title', newVal ?? m.common_copy());
        }
      }

      private async handleCopy(e: Event) {
        e.stopPropagation();
        if (!this._code || this._isCopied) return;

        try {
          await writeClipboardText(
            this._code,
            this.selectionRoot ? { selectionRoot: this.selectionRoot } : undefined,
          );
          if (!this.isConnected) return;
          this.setCopiedState(true);
          // 快速连点时，只让最新一次成功反馈持有恢复计时器。
          if (this._resetTimer !== undefined) clearTimeout(this._resetTimer);
          this._resetTimer = setTimeout(() => {
            this._resetTimer = undefined;
            this.setCopiedState(false);
          }, 2000);
        } catch (err) {
          console.error('Copy failed:', safeErrorKind(err));
        }
      }

      private setCopiedState(copied: boolean) {
        this._isCopied = copied;
        this._btn?.classList.toggle('copied', copied);
        if (!this._path) return;
        if (copied) {
          // 成功时直接换轮廓，再由 SVG 描边绘制对勾；若回程尚未结束则先停下。
          if (this._morph) this._morph.set(CHECK_ICON_PATH);
          else this._path.setAttribute('d', CHECK_ICON_PATH);
          return;
        }
        // 仅在恢复复制图标时使用原来的形变。
        this._morph ??= createMorph(this._path, CHECK_ICON_PATH, { reducedMotion: 'user' });
        this._morph.morphTo(COPY_ICON_PATH, COPY_ICON_SPRING);
      }

      private render() {
        const style = `
                :host { display: inline-block; vertical-align: middle; }
                button {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: var(--copy-button-width, 26px);
                    height: var(--copy-button-height, 26px);
                    padding: var(--copy-button-padding, 6px);
                    border-radius: var(--copy-button-radius, 8px);
                    border: 0;
                    background: transparent;
                    cursor: pointer;
                    color: var(--copy-button-color, #9ca3af);
                    outline: none;
                    transition: color 150ms ease, background-color 150ms ease;
                }
                button:focus-visible {
                    outline: 1px solid var(--color-border-strong, currentColor);
                    outline-offset: -1px;
                }
                /* iOS Safari 轻点后可能保留 :hover。仅允许具备真实悬浮能力的输入使用悬浮色。 */
                @media (hover: hover) and (pointer: fine) {
                    button:hover {
                        background: rgba(0, 0, 0, 0.05);
                        color: #4b5563;
                    }
                    :host-context(.dark) button:hover {
                        background: rgba(255, 255, 255, 0.1);
                        color: #e5e7eb;
                    }
                }
                svg {
                    width: var(--copy-button-icon-size, 14px);
                    height: var(--copy-button-icon-size, 14px);
                    stroke-width: 2;
                }
                @media (prefers-reduced-motion: no-preference) {
                    button.copied path {
                        stroke-dasharray: 1.1;
                        animation: copy-check-draw 220ms ease-in-out both;
                    }
                }
                /* 对勾路径从右端定义，负向偏移让笔画从左端开始，同时保留回程的原路径。 */
                @keyframes copy-check-draw {
                    from { stroke-dashoffset: -1.1; }
                    to { stroke-dashoffset: 0; }
                }
            `;

        this.shadowRoot!.innerHTML = `
                <style>${style}</style>
                <button type="button">
                    ${SVG_COPY}
                </button>
            `;

        this._btn = this.shadowRoot!.querySelector('button');
        this._path = this.shadowRoot!.querySelector('svg path');
        // 宿主未传 title 时使用本地化默认值，保证纯图标按钮始终有可读名称。
        this._btn?.setAttribute('title', this.getAttribute('title') ?? m.common_copy());
        this._btn?.addEventListener('click', (e) => this.handleCopy(e));
      }
    },
  );
}
