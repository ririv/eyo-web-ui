<script lang="ts">
  interface Props {
    headers: string[];
    rows: Record<string, string>[];
  }

  let { headers, rows }: Props = $props();
</script>

<div class="card-list scrollbar-hide">
  {#each rows as row, i (i)}
    <div class="card group transition-all hover:shadow-md active:scale-[0.99]">
      <!-- 卡片头部：仅保留极其低调的序号 -->
      <div class="card-header">
        <span class="index">#{i + 1}</span>
      </div>

      <!-- 卡片主体：所有列一视同仁 -->
      <div class="card-body">
        {#each headers as header (header)}
          <!-- 过滤空数据 -->
          {#if row[header]}
            <div class="info-row">
              <span class="label">{header}</span>
              <span class="value">{row[header]}</span>
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {/each}
  <div class="bottom-spacer"></div>
</div>

<style>
  .card-list {
    display: flex;
    flex-direction: column;
    /* 1. 稍微拉大间距（从 14px -> 16px），让卡片成为更独立的个体 */
    gap: 16px;
    padding: 16px;
    background-color: var(--color-bg-tertiary);
    height: 100%;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .card {
    background: var(--color-bg-primary);
    border-radius: 16px;
    padding: 16px 20px;

    /* 2. 边框变实：去掉之前的 0.5 透明度，用一条干净清爽的 1px 实线框住内容 */
    border: 1px solid var(--color-border-primary);

    /* 3. 阴影调优：稍微提高透明度（0.03 -> 0.06），让卡片有“浮在背景上”的纸张质感，但依然克制 */
    box-shadow:
      0 4px 16px rgba(0, 0, 0, 0.06),
      0 1px 3px rgba(0, 0, 0, 0.04);
  }

  .card-header {
    display: flex;
    justify-content: flex-start;
    margin-bottom: 12px;
    padding-bottom: 8px; /* 头部稍微收紧，配合较小的序号字号 */
    border-bottom: 1px dashed var(--color-border-primary);
  }

  /* 彻底还原你原本的精美设定：小字号、高透明度、主题强调色 */
  .index {
    font-size: 10px;
    font-weight: 800;
    color: var(--color-accent);
    opacity: 0.5;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .info-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 16px;
    margin-bottom: 10px;
    font-size: 13px;
    line-height: 1.5;
  }

  .info-row:last-child {
    margin-bottom: 0;
  }

  .label {
    color: var(--color-text-tertiary);
    font-weight: 600;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    flex-shrink: 0;
  }

  .value {
    color: var(--color-text-secondary);
    text-align: right;
    font-weight: 500;
    word-break: break-word;
    overflow-wrap: anywhere;
  }

  .bottom-spacer {
    height: 32px;
    flex-shrink: 0;
  }

  .scrollbar-hide::-webkit-scrollbar {
    display: none;
  }
</style>
