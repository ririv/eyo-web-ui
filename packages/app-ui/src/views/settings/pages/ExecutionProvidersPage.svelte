<script lang="ts">
  import { getContext, untrack } from 'svelte';
  import { Trash2, CircleAlert } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import SshConnectionActions from '../executionProviders/SshConnectionActions.svelte';
  import SshConnectionForm from '../executionProviders/SshConnectionForm.svelte';
  import LocalRemoteDesktop from '../executionProviders/LocalRemoteDesktop.svelte';
  import RemoteConnectionsGroup from '../executionProviders/RemoteConnectionsGroup.svelte';
  import TermuxIntegrationGroup from '../executionProviders/TermuxIntegrationGroup.svelte';
  import { SshConnectionEditor } from '../executionProviders/sshConnectionEditor.svelte';
  import { sshConnectionProfileLabel, type SshConnectionProfile } from '$lib/executionProviders/sshConnectionProfile';
  import {
    EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY,
    type ExecutionEnvironmentService,
  } from '$lib/executionProviders/executionEnvironmentService';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import {
    APP_BLOCK_BUTTON_DANGER_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
    APP_SETTINGS_FORM_STACK_CLASS,
  } from '$lib/styles/appControls';
  import { isRemoteDesktopAvailable } from '$lib/android/remoteDesktop';
  import { appView } from '$lib/stores/appState.svelte';

  /** 编辑页的标题由设置页标题栏显示，返回也走标题栏，与模型连接详情一致。 */
  let {
    connection,
    detailTitle = $bindable(null),
  }: {
    connection: { profileId: string | null } | null;
    detailTitle?: string | null;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const environmentService = getContext<ExecutionEnvironmentService>(EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY);
  const editor = new SshConnectionEditor(bridge, environmentService);

  let remoteDesktopAvailable = $state(false);
  $effect(() => {
    if (!editor.isAndroid) return;
    let active = true;
    void isRemoteDesktopAvailable(bridge).then((available) => {
      if (active) remoteDesktopAvailable = available;
    }).catch((error: unknown) => console.error('Failed to read remote desktop capability', error));
    return () => {
      active = false;
      remoteDesktopAvailable = false;
    };
  });

  let removingProfile = $state(false);
  const editingProfile = $derived(
    editor.profiles.find((profile) => profile.id === editor.editingProfileId),
  );

  /**
   * 编辑页是路由上的下一级，标题栏返回和系统返回键都靠路由退出。
   * 编辑器只跟随路由：进入时按 id 载入或新建，回到列表时清掉表单与凭据。
   */
  $effect.pre(() => {
    const route = connection;
    if (route?.profileId && editor.profileLoad.type !== 'ready') return;
    // 只跟随路由变化；载入表单会读写编辑器自身状态，不能成为这里的依赖。
    untrack(() => syncEditorWithRoute(route));
  });

  function syncEditorWithRoute(route: { profileId: string | null } | null) {
    if (route === null) {
      if (editor.view.type === 'editor') editor.closeEditor();
      return;
    }
    if (editor.view.type === 'editor' && editor.view.profileId === route.profileId) return;
    if (route.profileId === null) {
      editor.createProfile();
      return;
    }
    const profile = editor.profiles.find((item) => item.id === route.profileId);
    // 书签或返回历史可能指向已删除的配置，直接替换回列表。
    if (!profile) {
      if (appView.sshConnection === route) appView.selectSettingsPage('execution', true);
      return;
    }
    editor.loadProfile(profile);
  }

  // 新建保存后落到真实 id，用 replace 避免返回键再进入空白新建页。
  $effect(() => {
    const route = connection;
    // 离场时仍保留旧表单，但旧页异步保存结束后不能把用户重新带回编辑页。
    if (route?.profileId === null && appView.sshConnection === route && editor.editingProfileId !== null) {
      appView.openSshConnection(editor.editingProfileId, true);
    }
  });

  $effect(() => {
    if (editor.view.type === 'editor') untrack(() => void editor.refreshPasswordStatus());
  });

  $effect.pre(() => {
    detailTitle =
      connection === null
        ? null
        : editingProfile
          ? sshConnectionProfileLabel(editingProfile)
          : m.execution_provider_new_profile_title();
  });

  async function removeProfile(profile: SshConnectionProfile) {
    if (removingProfile) return;
    removingProfile = true;
    try {
      const result = await editor.removeProfile(profile);
      if (result.type === 'failed') {
        sharedMessageStore.error(result.message);
      } else if (appView.sshConnection?.profileId === profile.id) {
        appView.selectSettingsPage('execution', true);
      }
    } finally {
      removingProfile = false;
    }
  }

  function confirmProfileRemoval() {
    const profile = editingProfile;
    if (!profile) return;
    dialogStore.confirm({
      title: m.execution_provider_remove_profile(),
      message: m.execution_provider_remove_profile_confirm({
        name: sshConnectionProfileLabel(profile),
      }),
      confirmText: m.common_remove(),
      intent: 'danger',
      onConfirm: () => void removeProfile(profile),
    });
  }

  function reorderProfiles(ids: string[]) {
    try {
      environmentService.reorderProfiles(ids);
    } catch {
      sharedMessageStore.error(m.settings_save_failed());
    }
  }
</script>

<div class="space-y-8">
  {#if !editor.supportsSsh}
    <div
      class="flex items-start gap-2 rounded-control bg-warning/10 px-3 py-2.5 text-sm text-warning"
    >
      <CircleAlert size={17} class="mt-0.5 shrink-0" />
      <span>{m.execution_provider_ssh_unsupported()}</span>
    </div>
  {/if}

  <!--
    列表和编辑器是互斥的两个视图，不是上下堆叠的两块。
    同屏显示会让「选中了 A、同时在编辑 B」这种无关状态并存，用户没法判断
    下方表单属于哪一行。这里由 editor.view 这个和值决定渲染哪一个。
  -->
  {#if editor.view.type === 'list'}
    {#if editor.isAndroid}
      {#if remoteDesktopAvailable}
        <LocalRemoteDesktop />
      {/if}
      <TermuxIntegrationGroup />
    {/if}
    {#if editor.profileLoad.type === 'loading'}
      <p role="status" class="px-1 text-sm text-text-secondary">{m.execution_provider_profiles_loading()}</p>
    {:else if editor.profileLoad.type === 'failed'}
      <div class="flex flex-wrap items-center gap-2 px-1 text-sm">
        <p role="alert" class="text-text-secondary">{editor.profileLoad.message}</p>
        <button class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={() => editor.refreshProfiles()}>
          {m.execution_provider_profiles_retry()}
        </button>
      </div>
    {:else}
      <RemoteConnectionsGroup
        {editor}
        removing={removingProfile}
        onRemove={(profile) => void removeProfile(profile)}
        onReorder={reorderProfiles}
      />
    {/if}
  {:else}
    <div class={APP_SETTINGS_FORM_STACK_CLASS}>
      <fieldset class={APP_SETTINGS_FORM_STACK_CLASS} disabled={editor.connectionState.type === 'saving'}>
        <SshConnectionForm {editor} {remoteDesktopAvailable} />
      </fieldset>
      <SshConnectionActions {editor} />
      {#if editingProfile}
        <button
          type="button"
          class="{APP_BLOCK_BUTTON_DANGER_CLASS} w-full"
          disabled={removingProfile || editor.connectionState.type === 'saving'}
          onclick={confirmProfileRemoval}
        >
          <Trash2 size={16} />{m.execution_provider_remove_profile()}
        </button>
      {/if}
    </div>
  {/if}
</div>
