<script lang="ts">
  import {
    approvalPermissionReadIconUrl,
    approvalPermissionWriteIconUrl,
    interactionActionIconUrls,
    SvgIcon,
  } from '@ririv/icons';
  import type {
    ApprovalPermissionGroup,
    ApprovalPermissionKind,
  } from '../../presentation/approvalPermissions.js';

  type Disclosure =
    | { type: 'empty' }
    | { type: 'open' | 'closed'; kind: ApprovalPermissionKind };

  let { groups }: { groups: ApprovalPermissionGroup[] } = $props();
  const icons: Record<ApprovalPermissionKind, string> = {
    network: interactionActionIconUrls.globe,
    read: approvalPermissionReadIconUrl,
    write: approvalPermissionWriteIconUrl,
    deny: interactionActionIconUrls.ban,
  };
  const detailsId = $props.id();
  let disclosure = $state<Disclosure>({ type: 'empty' });
  let detailHeight = $state(0);
  const selected = $derived(disclosure.type === 'open' ? disclosure.kind : null);
  const displayedKind = $derived(disclosure.type === 'empty' ? null : disclosure.kind);
  const details = $derived(groups.find((group) => group.kind === displayedKind));
  const open = $derived(selected !== null && details !== undefined);

  function toggle(kind: ApprovalPermissionKind) {
    disclosure = { type: selected === kind ? 'closed' : 'open', kind };
  }
</script>

<div class="text-text-secondary">
  <div class="flex flex-wrap items-center gap-1.5">
    {#each groups as group (group.kind)}
      <button
        type="button"
        class="flex size-11 flex-col items-center justify-center gap-0.5 rounded-control text-xs tabular-nums select-none transition-colors hover:bg-surface-hover {selected === group.kind ? 'bg-surface-selected text-text-primary' : ''}"
        aria-label={group.label}
        aria-expanded={selected === group.kind}
        aria-controls={detailsId}
        onclick={() => toggle(group.kind)}
      >
        <SvgIcon src={icons[group.kind]} size={17} />
        <span aria-hidden="true" class="leading-none">{group.entries.length}</span>
      </button>
    {/each}
  </div>
  <!-- 只过渡一个容器的高度；切换时直接替换明细，收起时保留上一份内容供裁切。 -->
  <div
    id={detailsId}
    class="overflow-hidden transition-[height] duration-200 motion-reduce:transition-none"
    style:height={`${open ? detailHeight : 0}px`}
    aria-hidden={!open}
  >
    {#if details}
      <div class="pt-1" bind:offsetHeight={detailHeight}>
        <div class="rounded-control bg-surface-inset px-3 py-2 text-xs">
          <p class="font-medium text-text-primary">{details.name}</p>
          <ul class="mt-1 space-y-0.5 wrap-anywhere">
            {#each details.entries as entry}
              <li>{entry}</li>
            {/each}
          </ul>
        </div>
      </div>
    {/if}
  </div>
</div>
