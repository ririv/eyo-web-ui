import { Wrench } from '@lucide/svelte';
import { MockAction } from '$lib/bridge/mock';
import { androidMockToolGroups } from '$lib/bridge/mock/fixtures/androidTools';
import * as m from '$lib/paraglide/messages.js';
import type { MockScenarioActions, MockSection } from './types';

export function androidToolScenarios({ act }: MockScenarioActions): MockSection {
  return {
    id: 'android-tools',
    tab: 'tools',
    title: m.mock_android_tools(),
    entries: Object.entries(androidMockToolGroups).map(([namespace, tools]) => ({
      id: `android-tools-${namespace}`,
      label: namespace,
      entries: Object.keys(tools).map((tool) => {
        const key = `${namespace}.${tool}`;
        return { label: tool, title: key, icon: Wrench, run: act(MockAction.AndroidToolCall, key) };
      }),
    })),
  };
}
