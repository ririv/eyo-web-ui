import { Bot, FileText, Terminal, Webhook, Wrench } from '@lucide/svelte';
import { McpIcon } from '@ririv/agent-ui';
import type { BridgeClient } from '$lib/appServer';
import { MockAction } from '$lib/bridge/mock';
import { MOCK_CONVERSATION_RELAY_METHOD } from '$lib/bridge/mock/turns/conversationRelay';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { mockTaskTrack } from '../mockTaskTrack.svelte';
import type { MockScenarioActions, MockSection } from './types';

export function toolCallScenarios({ act, trigger }: MockScenarioActions, bridge: BridgeClient): MockSection[] {
  return [
    {
      id: 'subagents',
      tab: 'tools',
      title: m.mock_subagent_section(),
      entries: [
        {
          label: m.mock_subagent_states(),
          icon: Bot,
          run: () => {
            mockTaskTrack.showSubagents();
            trigger(MockAction.CollabToolCall, 'mixedStates');
          },
        },
        {
          label: 'Agent Tool',
          icon: Bot,
          run: () => {
            mockTaskTrack.showSubagents();
            trigger(MockAction.CollabToolCall);
          },
        },
        {
          label: m.mock_subagent_live(),
          icon: Bot,
          run: () => {
            mockTaskTrack.showSubagents();
            trigger(MockAction.CollabToolCall, 'live');
          },
        },
        {
          label: m.mock_hide_subagent_robot(),
          icon: Bot,
          pressed: () => mockTaskTrack.subagents === 'hidden',
          run: () => mockTaskTrack.toggleSubagents(),
        },
      ],
    },
    {
      id: 'tools',
      tab: 'tools',
      title: m.mock_tool_calls_section(),
      entries: [
        {
          label: 'Success',
          icon: Terminal,
          iconClass: 'text-accent',
          run: act(MockAction.StreamExec),
        },
        {
          label: m.mock_long_command_output(),
          icon: Terminal,
          iconClass: 'text-accent',
          run: act(MockAction.StreamExec, 'long'),
        },
        {
          label: m.mock_parallel_tool_calls_one_batch(),
          icon: Terminal,
          iconClass: 'text-accent',
          run: act(MockAction.ParallelToolCallsOneBatch),
        },
        {
          label: m.mock_parallel_tool_calls_two_batches(),
          icon: Terminal,
          iconClass: 'text-accent',
          run: act(MockAction.ParallelToolCallsTwoBatches),
        },
        {
          label: 'Failure',
          icon: Terminal,
          iconClass: 'text-red-500',
          run: act(MockAction.FailedExec),
        },
        {
          label: 'File Short',
          icon: FileText,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.FileChangeShort),
        },
        {
          label: 'File Overflow',
          icon: FileText,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.FileChangeOverflow),
        },
        {
          label: 'Patch Stream',
          icon: FileText,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.StreamFilePatch),
        },
        {
          label: 'MCP Tool',
          icon: McpIcon,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.McpToolCall),
        },
        {
          label: m.mock_long_error(),
          icon: McpIcon,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.McpToolCall, 'longError'),
        },
        {
          label: m.mock_client_tool(),
          icon: Wrench,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.ClientToolCall),
        },
        {
          label: m.mock_conversation_relay(),
          icon: Bot,
          run: async () => {
            try {
              await bridge.rpc(MOCK_CONVERSATION_RELAY_METHOD);
            } catch (error) {
              sharedMessageStore.error(error instanceof Error ? error.message : String(error));
            }
          },
        },
        {
          label: 'Hook Start',
          icon: Webhook,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.HookStart),
        },
        {
          label: 'Hook Done',
          icon: Webhook,
          iconClass: 'text-text-tertiary',
          run: act(MockAction.HookComplete),
        },
        { label: 'Output', icon: FileText, iconClass: 'text-accent', run: act(MockAction.Output) },
      ],
    },
  ];
}
