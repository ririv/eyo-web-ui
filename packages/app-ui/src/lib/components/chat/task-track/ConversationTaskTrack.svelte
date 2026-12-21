<script lang="ts">
  import { getContext, type ComponentProps } from 'svelte';
  import { TaskTrack } from '@ririv/agent-ui';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { isMock } from '$lib/bridge/mockMode';
  import * as m from '$lib/paraglide/messages.js';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { settings } from '$lib/stores/settings.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import type { SessionStatePayload } from '$lib/types';
  import { FLOATING_PANEL_MATERIAL } from '$lib/styles/floatingPanelMaterial';
  import { backgroundTasksWithOutput, type BackgroundTerminalSource } from './backgroundTerminalOutput';

  type Props = Omit<ComponentProps<typeof TaskTrack>,
    'threadId' | 'scheme' | 'tasks' | 'panelMaterial' | 'onCleanBackgroundTasks' | 'onStopBackgroundTask'
  > & { session: BackgroundTerminalSource & { sessionItem: Pick<SessionStatePayload['sessionItem'], 'threadId'> } };

  let { session, ...trackProps }: Props = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const threadId = $derived(session.sessionItem.threadId);
  const tasks = $derived(backgroundTasksWithOutput(session));

  function cleanBackgroundTerminals() {
    const targetThreadId = threadId;
    dialogStore.confirm({
      title: m.chat_task_background_clean_confirm_title(),
      message: m.chat_task_background_clean_confirm_message(),
      confirmText: m.chat_task_background_clean(),
      onConfirm: () => {
        // 确认授权针对打开对话框时的任务栏，不能清理后来切入的会话。
        if (threadId !== targetThreadId) return;
        void bridge.threadBackgroundTerminalsClean(targetThreadId)
          .then(async () => {
            await bridge.refreshBackgroundTerminals(targetThreadId);
            sharedMessageStore.success(m.chat_task_background_clean_success());
          })
          .catch((error) => {
            console.error('清理后台终端失败', safeErrorKind(error));
            sharedMessageStore.error(m.chat_task_background_clean_failed());
          });
      },
    });
  }

  function confirmStopBackgroundTerminal(processId: string) {
    const targetThreadId = threadId;
    dialogStore.confirm({
      title: m.chat_task_background_stop_confirm_title(),
      message: m.chat_task_background_stop_confirm_message(),
      confirmText: m.chat_task_background_stop(),
      intent: 'danger',
      onConfirm: () => {
        // 只确认打开弹窗时选中的进程；切到别的会话或进程已经退出时不再发起请求。
        if (threadId !== targetThreadId || !tasks.some((task) => task.id === processId)) return;
        void stopBackgroundTerminal(targetThreadId, processId);
      },
    });
  }

  async function stopBackgroundTerminal(targetThreadId: string, processId: string) {
    try {
      const { terminated } = await bridge.threadBackgroundTerminalsTerminate(targetThreadId, processId);
      await bridge.refreshBackgroundTerminals(targetThreadId);
      const stillRunning = bridge.getSessionSnapshot()
        ?.[targetThreadId]?.activeBackgroundTasks.some((task) => task.id === processId);
      if (!terminated && stillRunning) sharedMessageStore.error(m.chat_task_background_stop_failed());
    } catch (error) {
      console.error('停止后台终端失败', safeErrorKind(error));
      sharedMessageStore.error(m.chat_task_background_stop_failed());
    }
  }

  // 上游没有后台命令自然退出的通知；只在任务栏仍有进程且页面可见时核对列表。
  $effect(() => {
    const targetThreadId = threadId;
    if (!session.activeBackgroundTasks.length || isMock) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void bridge.refreshBackgroundTerminals(targetThreadId).catch((error) => {
        console.error('后台终端列表刷新失败', safeErrorKind(error));
      });
    };
    const interval = window.setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  });
</script>

<!-- 展开状态和实测高度只属于当前会话，即使切入的会话也有后台终端。 -->
{#key threadId}
  <TaskTrack
    {...trackProps}
    {threadId}
    scheme={settings.themeScheme}
    {tasks}
    panelMaterial={FLOATING_PANEL_MATERIAL}
    onCleanBackgroundTasks={cleanBackgroundTerminals}
    onStopBackgroundTask={confirmStopBackgroundTerminal}
  />
{/key}
