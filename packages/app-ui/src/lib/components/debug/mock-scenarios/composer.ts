import { nativeEditorHost } from '$lib/bridge/nativeEditor.svelte';
import { floatingConversationFor, phoneFloating } from '$lib/bridge/phoneFloating.svelte';
import type { BridgeClient } from '$lib/appServer';
import type { ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
import { MockAction } from '$lib/bridge/mock';
import { MOCK_COMPOSER_CLOUD_ATTACHMENTS } from '$lib/bridge/mock/composerCloudAttachments';
import { mockContextUsagePresets } from '$lib/bridge/mock/turns/tokenUsage';
import { appView, AppViewType } from '$lib/stores/appState.svelte';
import { settings } from '$lib/stores/settings.svelte';
import { findModelProvider } from '$lib/settings/providers';
import { providerCatalogsFor, providerCatalogTarget } from '$lib/settings/providerModelCatalogs';
import { McpIcon } from '@ririv/agent-ui';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import {
  Bot,
  MessageCircleQuestionMark,
  Play,
  FileText,
  Info,
  CheckCircle2,
  CircleAlert,
  Keyboard,
  Timer,
  CheckCheck,
  ArrowLeftRight,
  ShieldCheck,
  Smartphone,
  Undo2,
  Gauge,
} from '@lucide/svelte';
import { only, type MockScenarioActions, type MockSection } from './types';
import { openAgentViewportMock } from './viewport';
import { openMockComposerFailure, showMockChatFailure } from './chatFailures.svelte';

export function composerScenarios(
  { act, api, trigger }: MockScenarioActions,
  bridge: BridgeClient,
  executionEnvironments: ExecutionEnvironmentService,
  playMockIme: () => void,
): MockSection[] {
  async function mockEnvironmentSwitch() {
    const threadId = bridge.navigation.activeThreadId;
    if (!threadId) return;
    const { profileId } = await bridge.rpc<{ profileId: string }>(
      'i-mock/sshStorage/previewSavedPassword',
    );
    const selection = await executionEnvironments.selectionFor(`ssh:${profileId}`);
    if (!selection) throw new Error('Mock 的 SSH 配置不可用');
    bridge.selectExecutionEnvironment({ type: 'thread', threadId }, selection);
    sharedMessageStore.info(m.execution_environment_pending_note());
  }

  async function mockModelCatalog(
    scenario: 'normal' | 'duplicate' | 'unknown' | 'error' | 'slow' | 'retry',
  ) {
    await bridge.rpc('i-mock/modelCatalog/scenario', { scenario });
    const location = appView.modelSettingsLocation;
    if (
      appView.current === AppViewType.Settings &&
      location.type === 'detail' &&
      location.providerId === 'deepseek'
    ) {
      const env = settings.committedProviderEnvironment(bridge);
      const provider = findModelProvider(location.providerId);
      const target = env && provider ? providerCatalogTarget(provider, env) : null;
      if (target) void providerCatalogsFor(bridge).request(target, 'refresh');
      return;
    }
    window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'refresh' } }));
  }

  async function mockModelInitialization(scenario: 'ready' | 'notInitialized' | 'readFailed') {
    await bridge.rpc('i-mock/modelConfiguration/scenario', { scenario });
    // 恢复场景同时触发选择器重试，让菜单未打开时也能看到模型按钮恢复。
    const type = scenario === 'ready' ? 'reconnect' : 'initial';
    window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type } }));
  }

  async function openNativeQuestionnaireMock() {
    const state = bridge.getSessionSnapshot();
    const threadId = bridge.navigation.activeThreadId;
    const session = threadId ? state?.[threadId] : undefined;
    if (!session) throw new Error('请先打开一个 Mock 会话');
    if (session.pendingInteractions[0]?.type !== 'userInput') {
      trigger(MockAction.UserInput, { placement: 'next' });
    }
    await openAgentViewportMock(bridge);
  }

  /** 模拟 Rust 发出的确认消息；只走同一套页面审批，不建立真实连接。 */
  async function requestMockSshConnection(
    target: 'ssh' | 'verifiedSsh',
  ): Promise<Record<string, unknown>> {
    const threadId = bridge.navigation.activeThreadId;
    if (!threadId) throw new Error('请先打开一个 Mock 会话');
    return bridge.rpc('i-mock/executionEnvironment/requestApproval', { threadId, target });
  }

  /** 模拟 Android 发出的确认请求，不调用真实系统权限接口。 */
  async function requestMockPhoneControl(
    scenario: string,
    source: 'adb' | 'shizuku',
  ): Promise<Record<string, unknown>> {
    const threadId = bridge.navigation.activeThreadId;
    if (!threadId) throw new Error('请先打开一个 Mock 会话');
    const result = await bridge.rpc<Record<string, unknown>>(
      'i-mock/phoneControl/requestApproval',
      {
        threadId,
        scenario,
        source,
      },
    );
    appView.switchToChat();
    return result;
  }

  async function switchMockFloatingConversation() {
    const active = bridge.navigation.activeThreadId;
    const request = phoneFloating.state;
    const targets = ['mock-thread-id', 'mock-running-thread-id', 'mock-pending-thread-id'];
    if (request.type === 'open') {
      const target = targets[(targets.indexOf(active ?? '') + 1) % targets.length]!;
      await bridge.openSession(target);
    } else {
      phoneFloating.apply({
        action: 'open',
        requestId: Date.now(),
        conversation: floatingConversationFor(active),
        panel: 'icon',
        background: true,
      });
    }
  }

  return [
    {
      id: 'bottom',
      tab: 'main',
      title: 'Bottom',
      entries: [
        {
          label: 'Approval',
          icon: Play,
          iconClass: 'text-red-500',
          run: act(MockAction.PendingApproval),
        },
        {
          label: m.mock_approval_queue(),
          icon: Play,
          iconClass: 'text-red-500',
          run: act(MockAction.ApprovalQueue),
        },
        {
          label: m.mock_network_approval(),
          icon: Play,
          iconClass: 'text-red-500',
          run: act(MockAction.NetworkApproval),
        },
        {
          label: m.approval_additional_permissions_title(),
          icon: ShieldCheck,
          iconClass: 'text-amber-500',
          run: act(MockAction.AdditionalPermissionsApproval),
        },
        {
          label: m.mock_mixed_permissions_approval(),
          icon: ShieldCheck,
          iconClass: 'text-amber-500',
          run: act(MockAction.MixedAdditionalPermissionsApproval),
        },
        { label: m.mock_ask_user(), icon: MessageCircleQuestionMark, iconClass: 'text-accent', run: act(MockAction.UserInput) },
        { label: m.mock_short_question(), icon: MessageCircleQuestionMark, iconClass: 'text-accent', run: act(MockAction.ShortUserInput) },
        {
          label: m.mock_card_reply_send_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.mock_card_reply_send_failed(), () => showMockChatFailure(bridge, 'interaction')),
        },
        ...only(nativeEditorHost.floatingChat, [
          {
            label: m.mock_native_questionnaire(),
            icon: Bot,
            run: api('native questionnaire preview', openNativeQuestionnaireMock),
          },
        ]),
        {
          label: m.chat_queue_edit_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.chat_queue_edit_failed(), () => openMockComposerFailure(bridge, 'edit-queue')),
        },
        {
          label: m.mock_mcp_request(),
          icon: McpIcon,
          iconClass: 'text-amber-500',
          run: act(MockAction.Elicitation),
        },
        ...only(nativeEditorHost.floatingChat, [
          {
            label: m.mock_native_mcp_form(),
            icon: McpIcon,
            run: api('native MCP form preview', async () => {
              trigger(MockAction.Elicitation, { placement: 'next' });
              await openAgentViewportMock(bridge);
            }),
          },
        ]),
        {
          label: m.mock_file_change_approval(),
          icon: FileText,
          run: api('file change approval preview', async () => {
            trigger(MockAction.FileChangeApproval);
            if (nativeEditorHost.floatingChat) await openAgentViewportMock(bridge);
          }),
        },
        {
          label: m.mock_ssh_connection_approval(),
          icon: Play,
          iconClass: 'text-red-500',
          run: api('ssh/connect approval', () => requestMockSshConnection('ssh')),
        },
        ...only(nativeEditorHost.floatingChat, [
          {
            label: m.mock_native_ssh_login(),
            icon: Bot,
            run: api('native SSH login preview', async () => {
              await requestMockSshConnection('verifiedSsh');
              await openAgentViewportMock(bridge);
            }),
          },
        ]),
        {
          label: m.mock_phone_control_waiting_approval(),
          icon: ShieldCheck,
          run: api('phone_control shell approval', () =>
            requestMockPhoneControl('shizukuShell', 'shizuku'),
          ),
        },
        ...only(!nativeEditorHost.floatingChat, [
          {
            label: m.mock_floating_assistant_switch_conversation(),
            icon: Smartphone,
            run: switchMockFloatingConversation,
          },
        ]),
        {
          label: m.mock_phone_control_adb_approval(),
          icon: ShieldCheck,
          iconClass: 'text-red-500',
          run: api('phone_control adb approval', () =>
            requestMockPhoneControl('shizukuShell', 'adb'),
          ),
        },
        {
          label: m.mock_phone_control_root_approval(),
          icon: ShieldCheck,
          iconClass: 'text-red-500',
          run: api('phone_control root approval', () =>
            requestMockPhoneControl('shizukuRoot', 'shizuku'),
          ),
        },
        {
          label: m.mock_resolve_current_request(),
          icon: CheckCheck,
          run: act(MockAction.ResolveCurrentInteraction),
        },
        ...only(!nativeEditorHost.available, [
          {
            label: m.mock_ime_animation(),
            icon: Keyboard,
            run: playMockIme,
          },
        ]),
        {
          label: m.mock_environment_switch(),
          icon: ArrowLeftRight,
          run: api('SSH 环境切换', mockEnvironmentSwitch),
        },
        {
          label: m.mock_system_back(),
          icon: Undo2,
          run: () => {
            if (window.WebUiNavigation?.back() !== true) {
              sharedMessageStore.info(m.mock_system_back_exit());
            }
          },
        },
        {
          label: m.mock_cloud_attachments(),
          icon: FileText,
          run: () => { window.dispatchEvent(new Event(MOCK_COMPOSER_CLOUD_ATTACHMENTS)); },
        },
        {
          id: 'bottom:context-usage',
          label: m.mock_context_usage(),
          entries: Object.entries(mockContextUsagePresets).map(([preset, { percent }]) => ({
            label: preset === 'withoutBreakdown' ? m.mock_context_usage_without_breakdown()
              : preset === 'contextTotalOnly' ? m.context_usage_total_only()
              : m.context_usage_left({ percent }),
            icon: Gauge,
            run: () =>
              trigger(MockAction.ContextUsage, {
                preset,
                threadId: bridge.navigation.activeThreadId,
              }),
          })),
        },
        {
          id: 'bottom:model-selection',
          label: m.mock_model_menu(),
          entries: [
            {
              label: m.mock_model_loading(),
              icon: Play,
              iconClass: 'text-amber-500',
              run: act(MockAction.ModelLoading),
            },
            {
              label: m.mock_model_loaded(),
              icon: CheckCircle2,
              iconClass: 'text-emerald-500',
              run: act(MockAction.ModelLoadingClear),
            },
            {
              label: m.mock_model_not_initialized(),
              icon: CircleAlert,
              run: api('model not initialized', () => mockModelInitialization('notInitialized')),
            },
            {
              label: m.mock_model_read_failed(),
              icon: CircleAlert,
              run: api('model read failed', () => mockModelInitialization('readFailed')),
            },
            {
              label: m.mock_model_initialization_ready(),
              icon: CheckCircle2,
              run: api('model initialization ready', () => mockModelInitialization('ready')),
            },
            {
              label: m.mock_model_save_environment_failure(),
              icon: CircleAlert,
              run: api('model connection save failure', () =>
                bridge.rpc('i-mock/modelConfiguration/failNextSave', { step: 'environment' }),
              ),
            },
            {
              label: m.mock_model_save_definition_failure(),
              icon: CircleAlert,
              run: api('model runtime configuration save failure', () =>
                bridge.rpc('i-mock/modelConfiguration/failNextSave', { step: 'definition' }),
              ),
            },
            {
              label: m.mock_model_slow_switch(),
              icon: Info,
              run: api('delay next provider switch', () =>
                bridge.rpc('i-mock/modelConfiguration/delayNextSelection'),
              ),
            },
            {
              label: m.mock_model_complete_turn(),
              icon: CheckCircle2,
              run: api('model selection turn completed', () =>
                bridge.rpc('i-mock/modelConfiguration/completeTurn'),
              ),
            },
            {
              label: m.mock_model_catalog_deepseek(),
              icon: Bot,
              run: () => mockModelCatalog('normal'),
            },
            {
              label: m.mock_model_catalog_openai_update(),
              icon: Bot,
              run: api(m.mock_model_catalog_openai_update(), () =>
                bridge.rpc('i-mock/modelCatalog/publishOpenAi'),
              ),
            },
            {
              label: m.mock_model_catalog_duplicate(),
              icon: Info,
              run: () => mockModelCatalog('duplicate'),
            },
            {
              label: m.mock_model_catalog_unknown(),
              icon: Info,
              run: () => mockModelCatalog('unknown'),
            },
            {
              label: m.mock_model_catalog_error(),
              icon: CircleAlert,
              run: () => mockModelCatalog('error'),
            },
            {
              label: m.mock_model_catalog_slow(),
              icon: Timer,
              run: () => mockModelCatalog('slow'),
            },
            {
              label: m.mock_model_catalog_retry(),
              icon: Timer,
              run: () => mockModelCatalog('retry'),
            },
          ],
        },
      ],
    },
  ];
}
