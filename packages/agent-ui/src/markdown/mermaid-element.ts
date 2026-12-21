import { render } from 'pele';
import { registerCopyButton } from '../clipboard/copyButton.js';
import * as m from '../paraglide/messages.js';

let nextDiagramId = 0;

/**
 * Web Component: <mermaid-block>
 * Features:
 * 1. Shadow DOM isolation.
 * 2. View switching between Chart and Source Code.
 * 3. Copy source code functionality (via copy-button).
 */
export function registerMermaidElement() {
  if (typeof customElements === 'undefined' || customElements.get('mermaid-block')) return;
  registerCopyButton();
  customElements.define(
    'mermaid-block',
    class extends HTMLElement {
      private _container: HTMLDivElement;
      private readonly _diagramId = `chat-diagram-${++nextDiagramId}`;
      private _chartWidth: number | undefined;
      private readonly _resizeObserver: ResizeObserver;
      private _renderTimeout: ReturnType<typeof setTimeout> | undefined;
      private _latestCode = '';
      private _btnChart: HTMLElement | null = null;
      private _btnCode: HTMLElement | null = null;
      private _codeView: HTMLElement | null = null;
      private _label: HTMLElement | null = null;

      constructor() {
        super();
        this.attachShadow({ mode: 'open' });
        // WebKit 不支持 :host-context；图表和外层控件一起继承宿主的语义颜色。
        this.shadowRoot!.innerHTML = `
                <style>
                    :host { display: block; margin: 1.5rem 0; }
                    .container {
                        position: relative;
                        border-radius: 0.75rem;
                        border: 1px solid var(--color-border-subtle);
                        background-color: var(--color-surface-base);
                        overflow: hidden;
                        display: flex;
                        flex-direction: column;
                        transition: border-color 0.3s;
                    }

                    /* Header Styling - Minimal & Transparent */
                    .header {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        padding: 0.5rem 1rem;
                        background: transparent;
                    }

                    .label {
                        font-size: 10px;
                        font-weight: 700;
                        letter-spacing: 0.05em;
                        color: var(--color-text-tertiary);
                        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
                    }

                    .header-right {
                        display: flex;
                        align-items: center;
                        gap: 0.5rem;
                    }

                    .tabs {
                        display: flex;
                        gap: 0.25rem;
                        background-color: var(--color-surface-muted);
                        padding: 2px;
                        border-radius: 6px;
                    }

                    .tab-btn {
                        padding: 2px 10px;
                        font-size: 10px;
                        font-weight: 600;
                        border-radius: 4px;
                        border: none;
                        cursor: pointer;
                        transition: all 0.2s;
                        background: transparent;
                        color: var(--color-text-secondary);
                    }
                    .tab-btn.active {
                        background-color: var(--color-surface-base);
                        color: var(--color-text-primary);
                        box-shadow: var(--shadow-app-control);
                    }
                    copy-button { --copy-button-color: var(--color-text-tertiary); }

                    /* Content Area */
                    .content {
                        width: 100%;
                        min-height: 100px;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        overflow-x: auto;
                        box-sizing: border-box;
                    }

                    #chart-view {
                        --pele-bg: var(--color-surface-base);
                        --pele-fg: var(--color-text-primary);
                        --pele-muted: var(--color-text-tertiary);
                        --pele-line: var(--color-text-tertiary);
                        --pele-surface: var(--color-surface-muted);
                        --pele-surface-alt: var(--color-surface-muted);
                        --pele-border: var(--color-border-strong);
                        box-sizing: border-box;
                        min-width: 0;
                        padding: 1.5rem;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        width: 100%;
                    }

                    pre {
                        text-align: left;
                        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
                        font-size: 13px;
                        line-height: 1.6;
                        color: var(--color-text-secondary);
                        background-color: var(--color-surface-muted);
                        padding: 1rem 1.25rem !important;
                        margin: 0 !important;
                        white-space: pre-wrap;
                        width: 100%;
                        box-sizing: border-box;
                    }

                    svg { max-width: 100%; min-width: 0; height: auto; }
                    .render-error {
                        color: var(--color-text-tertiary);
                        font-size: 12px;
                        line-height: 1.5;
                        text-align: center;
                    }
                    .view-hidden { display: none !important; }
                </style>
                <div class="container">
                    <div class="header">
                        <span class="label">Mermaid</span>
                        <div class="header-right">
                            <div class="tabs">
                                <button id="btn-chart" class="tab-btn active">${m.mermaid_tab_chart()}</button>
                                <button id="btn-code" class="tab-btn">${m.mermaid_tab_source()}</button>
                            </div>
                            <copy-button id="cp-btn"></copy-button>
                        </div>
                    </div>
                    <div class="content">
                        <div id="chart-view"></div>
                        <pre id="code-view" class="view-hidden"></pre>
                    </div>
                </div>
            `;
        this._container = this.shadowRoot!.getElementById('chart-view') as HTMLDivElement;
        this._resizeObserver = new ResizeObserver(([entry]) => {
          if (!entry || !this.isConnected) return;
          const width = Math.floor(entry.contentRect.width);
          // 源码页隐藏图表时宽度是 0；也不因 SVG 自己撑高容器而重排。
          if (width <= 0 || width === this._chartWidth) return;
          this._chartWidth = width;
          if (this._renderTimeout === undefined) this.renderChart();
        });
        this.setupTabs();
      }

      private setupTabs() {
        this._btnChart = this.shadowRoot!.getElementById('btn-chart');
        this._btnCode = this.shadowRoot!.getElementById('btn-code');
        this._codeView = this.shadowRoot!.getElementById('code-view');
        this._label = this.shadowRoot!.querySelector('.label');

        this._btnChart?.addEventListener('click', () => this.setView('chart'));
        this._btnCode?.addEventListener('click', () => this.setView('code'));
      }

      private setView(view: 'chart' | 'code') {
        if (view === 'chart') {
          this._btnChart?.classList.add('active');
          this._btnCode?.classList.remove('active');
          this._container.classList.remove('view-hidden');
          this._codeView?.classList.add('view-hidden');
        } else {
          this._btnCode?.classList.add('active');
          this._btnChart?.classList.remove('active');
          this._codeView?.classList.remove('view-hidden');
          this._container.classList.add('view-hidden');
        }
      }

      static get observedAttributes() {
        return ['code', 'lang', 'streaming', 'uid'];
      }

      connectedCallback() {
        this._resizeObserver.observe(this._container);
        this.syncAndRenderCurrentCode();
      }

      disconnectedCallback() {
        this._resizeObserver.disconnect();
        this._chartWidth = undefined;
        clearTimeout(this._renderTimeout);
        this._renderTimeout = undefined;
      }

      attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null) {
        if (oldVal === newVal) return;
        if (name === 'uid') {
          this._container.replaceChildren();
          this.setView('chart');
          this.syncAndRenderCurrentCode();
        }
        if (name === 'code') {
          this.syncData(newVal ?? '');
          this.handleCodeChange(newVal ?? '');
        }
        if (name === 'lang') {
          this.syncLabel();
        }
        if (name === 'streaming') {
          this.handleCodeChange(this.getAttribute('code') || '');
        }
      }

      private syncAndRenderCurrentCode() {
        const code = this.getAttribute('code') || '';
        this.syncData(code);
        this.syncLabel();
        this.handleCodeChange(code);
      }

      private syncLabel() {
        if (this._label) {
          this._label.textContent = this.getAttribute('lang') || 'mermaid';
        }
      }

      private syncData(code: string) {
        const codeView = this.shadowRoot!.getElementById('code-view');
        if (codeView) codeView.textContent = code;
        const cpBtn = this.shadowRoot!.getElementById('cp-btn');
        if (cpBtn) cpBtn.setAttribute('content', encodeURIComponent(code));
      }

      private handleCodeChange(code: string) {
        this._latestCode = code;
        if (!this.isConnected) return;
        const isStreaming = this.getAttribute('streaming') === 'true';
        if (isStreaming && this._renderTimeout !== undefined) return;
        // 流结束时不等下一次节流窗口，直接调度最终版本。
        clearTimeout(this._renderTimeout);
        this._renderTimeout = setTimeout(
          () => {
            this._renderTimeout = undefined;
            this.renderChart();
          },
          isStreaming ? 200 : 0,
        );
      }

      private renderChart() {
        if (this._chartWidth === undefined) return;
        const code = this._latestCode;
        if (!code.trim()) {
          this._container.replaceChildren();
          return;
        }
        try {
          // 消息里的图定义不应自行发起外部请求或绕开应用的导航入口。
          const { svg } = render(code, {
            idPrefix: this._diagramId,
            links: false,
            images: false,
            // 用图表可用宽度重新布局，但不替作者更改流程方向。
            maxWidth: this._chartWidth,
            autoDirection: false,
          });
          this._container.innerHTML = svg;
        } catch {
          // 流式片段可能尚未闭合，保留上一帧；完整输入无效时才报告错误。
          if (this.getAttribute('streaming') === 'true') return;
          const error = document.createElement('div');
          error.className = 'render-error';
          error.textContent = m.mermaid_render_failed();
          this._container.replaceChildren(error);
        }
      }
    },
  );
}
