import { mockStartupPreview } from '../mockStartupPreview.svelte';
import type { BridgeClient } from '$lib/appServer';
import { MockAction } from '$lib/bridge/mock';
import { contextCompactionIconUrl } from '@ririv/icons';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import {
  Bot,
  ChartNoAxesCombined,
  Shapes,
  Play,
  Square,
  FileText,
  Image,
  Eraser,
  CircleAlert,
  Wifi,
  Sigma,
  Rocket,
  Unplug,
  PlugZap,
} from '@lucide/svelte';
import type { MockScenarioActions, MockSection } from './types';
import { openMockComposerFailure, showMockChatFailure } from './chatFailures.svelte';

export function chatScenarios(
  { act, api, trigger }: MockScenarioActions,
  bridge: BridgeClient,
  replyDemo: {
    phase: () => 'replying' | 'retrying' | 'finalReplying' | null;
    active: () => boolean;
  },
): MockSection[] {
  return [
    {
      id: 'messages',
      tab: 'main',
      title: 'Messages',
      entries: [
        {
          label: 'Stream',
          icon: FileText,
          iconClass: 'text-pink-600',
          run: act(MockAction.StreamRichContent),
        },
        {
          label: 'Mermaid',
          icon: FileText,
          iconClass: 'text-teal-500',
          run: act(MockAction.StreamMermaidDiagram),
        },
        {
          label: m.mock_echarts(),
          icon: ChartNoAxesCombined,
          run: act(MockAction.StreamECharts),
        },
        {
          label: m.mock_svg(),
          icon: Shapes,
          run: act(MockAction.StreamSvg),
        },
        { label: 'Math', icon: Sigma, iconClass: 'text-blue-500', run: act(MockAction.StreamMath) },
        {
          label: 'Static',
          icon: FileText,
          iconClass: 'text-pink-500',
          run: act(MockAction.StaticRichContent),
        },
        {
          label: m.mock_high_contrast_background(),
          icon: Image,
          run: act(MockAction.HighContrastBackground),
        },
        {
          label: m.mock_interactive_preview(),
          icon: FileText,
          run: act(MockAction.InteractiveHtml),
        },
        {
          label: m.mock_interactive_calculator(),
          icon: Sigma,
          run: act(MockAction.InteractiveCalculator),
        },
        {
          label: m.mock_interactive_preview_failure(),
          icon: FileText,
          run: act(MockAction.InteractiveHtmlFailure),
        },
        {
          label: 'Full Flow',
          icon: Play,
          iconClass: 'text-orange-500',
          run: act(MockAction.FullFlowSimulation),
        },
        {
          label: m.mock_reasoning_summary_roll(),
          icon: Play,
          run: act(MockAction.ReasoningSummaryRoll),
        },
        {
          label: m.mock_stream_reasoning(),
          icon: Play,
          run: act(MockAction.StreamReasoning),
        },
        {
          label: m.mock_message_edit(),
          icon: Play,
          iconClass: 'text-amber-500',
          run: act(MockAction.ShowMessageEdit),
        },
        {
          label: 'Turn Running',
          icon: Bot,
          iconClass: 'text-orange-500',
          run: act(MockAction.ToggleAgentTurn),
        },
        {
          label: m.mock_replying(),
          icon: Play,
          pressed: () => replyDemo.phase() === 'replying',
          run: act(MockAction.ReplyInProgress),
        },
        {
          label: m.mock_reply_retry(),
          icon: Wifi,
          iconClass: 'text-[color:var(--color-chat-retry)]',
          pressed: () => replyDemo.phase() === 'retrying',
          run: act(MockAction.ServerRetry),
        },
        {
          label: m.mock_final_replying(),
          icon: Play,
          pressed: () => replyDemo.phase() === 'finalReplying',
          run: act(MockAction.FinalReplyInProgress),
        },
        {
          label: m.mock_stop_reply_demo(),
          icon: Square,
          disabled: !replyDemo.active(),
          run: act(MockAction.StopReplyDemo),
        },
        {
          label: m.mock_miss_turn_completion(),
          icon: Bot,
          run: () =>
            trigger(
              MockAction.MissTurnCompletion,
              bridge.navigation.activeThreadId ?? undefined,
            ),
        },
        { label: m.mock_enter_background(), icon: Square, run: act(MockAction.EnterBackground) },
        { label: m.mock_resume_foreground(), icon: Play, run: act(MockAction.ResumeForeground) },
        { label: 'Clear Chat', icon: Eraser, danger: true, run: act(MockAction.Clear) },
      ],
    },
    {
      id: 'sessions',
      tab: 'main',
      title: m.mock_sessions_section(),
      entries: [
        {
          label: m.mock_session_loading(),
          icon: Play,
          iconClass: 'text-purple-500',
          run: act(MockAction.ToggleSessionLoading),
        },
        {
          label: m.chat_load_history_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.chat_load_history_failed(), () => showMockChatFailure(bridge, 'history')),
        },
        {
          label: m.mock_long_conversation(),
          icon: FileText,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.LongConversation),
        },
      ],
    },
    {
      id: 'mcp-startup',
      tab: 'main',
      title: m.mock_mcp_startup_section(),
      entries: [
        {
          label: m.chat_mcp_state_starting(),
          icon: Play,
          iconClass: 'text-blue-500',
          run: act(MockAction.McpStatusStarting),
        },
        {
          label: m.chat_mcp_state_failed(),
          icon: Play,
          iconClass: 'text-red-500',
          run: act(MockAction.McpStatusFailed),
        },
        {
          label: m.chat_mcp_state_ready(),
          icon: Play,
          iconClass: 'text-green-500',
          run: act(MockAction.McpStatusReady),
        },
        {
          label: m.mock_mcp_startup_clear(),
          icon: Play,
          iconClass: 'text-text-muted',
          run: act(MockAction.McpStatusClear),
        },
      ],
    },
    {
      id: 'environment-connection',
      tab: 'main',
      title: m.mock_environment_connection_section(),
      entries: [
        {
          label: m.chat_mcp_state_starting(),
          icon: Play,
          iconClass: 'text-blue-500',
          run: act(MockAction.EnvironmentConnecting),
        },
        {
          label: m.chat_mcp_state_failed(),
          icon: Play,
          iconClass: 'text-red-500',
          run: act(MockAction.EnvironmentFailed),
        },
        {
          label: m.mock_mcp_startup_clear(),
          icon: Play,
          iconClass: 'text-text-muted',
          run: act(MockAction.EnvironmentClear),
        },
      ],
    },
    {
      id: 'compaction',
      tab: 'main',
      title: 'Compaction',
      entries: [
        { label: m.chat_context_compacting(), action: MockAction.CompactionStart },
        { label: m.chat_context_compacted(), action: MockAction.CompactionComplete },
        { label: m.chat_context_compaction_failed(), action: MockAction.CompactionFail },
        { label: m.chat_context_compaction_interrupted(), action: MockAction.CompactionInterrupt },
      ].map(({ label, action }) => ({
        label,
        iconSrc: contextCompactionIconUrl,
        run: act(action),
      })),
    },
    {
      id: 'interactions',
      tab: 'main',
      title: 'Interactions',
      entries: [
        {
          label: m.mock_welcome_screen(),
          icon: Rocket,
          pressed: () => mockStartupPreview.mode === 'welcome',
          run: () => {
            if (mockStartupPreview.mode === 'welcome') mockStartupPreview.setMode('idle');
            else mockStartupPreview.openWelcome('model');
          },
        },
        {
          label: m.mock_startup_screen(),
          icon: Rocket,
          pressed: () => mockStartupPreview.mode === 'loading',
          run: () =>
            mockStartupPreview.setMode(mockStartupPreview.mode === 'loading' ? 'idle' : 'loading'),
        },
        {
          label: m.connection_backend_startup_failed(),
          icon: CircleAlert,
          pressed: () => mockStartupPreview.mode === 'failed',
          run: () =>
            mockStartupPreview.setMode(mockStartupPreview.mode === 'failed' ? 'idle' : 'failed'),
        },
        {
          label: m.connection_disconnected(),
          icon: Unplug,
          pressed: () => mockStartupPreview.mode === 'disconnected',
          run: () =>
            mockStartupPreview.setMode(
              mockStartupPreview.mode === 'disconnected' ? 'idle' : 'disconnected',
            ),
        },
        {
          label: m.mock_disconnect_response(),
          icon: Unplug,
          run: () => {
            trigger(MockAction.DisconnectInteractionResponse);
            sharedMessageStore.info(m.mock_response_disconnected());
          },
        },
        {
          label: m.mock_reconnect_response(),
          icon: PlugZap,
          run: () => {
            trigger(MockAction.ReconnectInteractionResponse);
            sharedMessageStore.info(m.mock_response_reconnected());
          },
        },
        {
          label: m.mock_fail_next_response(),
          icon: CircleAlert,
          run: () => {
            trigger(MockAction.FailNextInteractionResponse);
            sharedMessageStore.info(m.mock_fail_next_response_armed());
          },
        },
        {
          label: m.chat_send_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.chat_send_failed(), () => showMockChatFailure(bridge, 'send')),
        },
        {
          label: m.mock_chat_lost_send_reply(),
          icon: CircleAlert,
          run: api(m.mock_chat_lost_send_reply(), () => openMockComposerFailure(bridge, 'lost-send-reply')),
        },
        {
          label: m.mock_chat_lost_send_not_found(),
          icon: CircleAlert,
          run: api(m.mock_chat_lost_send_not_found(), () => openMockComposerFailure(bridge, 'lost-send-not-found')),
        },
        {
          label: m.mock_chat_late_start_reply(),
          icon: CircleAlert,
          run: api(m.mock_chat_late_start_reply(), () => openMockComposerFailure(bridge, 'late-start-reply')),
        },
        {
          label: m.chat_continue_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.chat_continue_failed(), () => openMockComposerFailure(bridge, 'continue')),
        },
        {
          label: m.mock_chat_interrupt_failure(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.chat_interrupt_failed(), () => openMockComposerFailure(bridge, 'interrupt')),
        },
        {
          label: m.mock_fail_next_message(),
          icon: CircleAlert,
          run: act(MockAction.FailNextTurnStart),
        },
      ],
    },
  ];
}
