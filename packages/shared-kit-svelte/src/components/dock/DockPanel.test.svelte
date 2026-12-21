<script lang="ts">
  import { DockPanel, type DockTab } from '../../../index';

  let tabs = $state<DockTab<'preview'>[]>([
    { id: 'alpha', kind: 'preview', title: 'Alpha', closable: true },
  ]);
  let activeTabId = $state('alpha');

  function add() {
    tabs = [...tabs, { id: 'beta', kind: 'preview', title: 'Beta', closable: true }];
    activeTabId = 'beta';
  }

  function close(tab: DockTab<'preview'>) {
    tabs = tabs.filter(({ id }) => id !== tab.id);
    if (activeTabId === tab.id) activeTabId = tabs[0]?.id ?? '';
  }
</script>

<DockPanel {tabs} {activeTabId} onActivate={(tab) => (activeTabId = tab.id)} onAdd={add} onClose={close}
  addLabel="添加标签" closeLabel={(tab) => `关闭 ${tab.title}`}>
  {#snippet content(tab)}
    <div data-content>{tab.title}</div>
  {/snippet}
</DockPanel>
