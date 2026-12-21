import { ArrowLeftRight, FolderKey, LoaderCircle } from '@lucide/svelte';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { appView, AppViewType } from '$lib/stores/appState.svelte';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import { mockSidebarDragGuide } from '../mockSidebarDragGuide.svelte';
import { mockStartupPreview } from '../mockStartupPreview.svelte';
import type { MockScenarioActions, MockSection } from './types';

export function sidebarScenarios({ api }: Pick<MockScenarioActions, 'api'>, bridge: BridgeClient): MockSection {
  return {
    id: 'sidebar',
    tab: 'main',
    title: m.mock_sidebar_section(),
    entries: [
      {
        label: m.mock_project_folder_permission(),
        icon: FolderKey,
        run: api(m.mock_project_folder_permission(), async () => {
          await bridge.rpc('i-mock/systemPermissions/set', { scenario: 'fresh' });
          await bridge.rpc('i-mock/projectDirectory/requirePermission');
          appPlatform.set('android');
        }),
      },
      {
        label: m.mock_sidebar_delay_session_action(),
        icon: LoaderCircle,
        run: api(m.mock_sidebar_delay_session_action(), () => bridge.rpc('i-mock/sessionAction/delayNext')),
      },
      {
        label: m.mock_sidebar_drag_guide(),
        icon: ArrowLeftRight,
        run: () => {
          mockStartupPreview.setMode('idle');
          if (appView.current !== AppViewType.Chat) appView.switchToChat();
          mockSidebarDragGuide.request();
        },
      },
    ],
  };
}
