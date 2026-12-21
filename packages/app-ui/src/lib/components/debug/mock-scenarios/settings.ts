import type { RightPanelInputMode } from '$lib/plugins/rightPanels';
import { appPlatform, PLATFORMS } from '$lib/stores/appPlatform.svelte';
import type { BridgeClient } from '$lib/appServer';
import type { ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
import { MockAction } from '$lib/bridge/mock';
import { appView } from '$lib/stores/appState.svelte';
import { settings } from '$lib/stores/settings.svelte';
import { CHATGPT_PROVIDER_ENABLED } from '$lib/settings/providerAvailability';
import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';
import * as m from '$lib/paraglide/messages.js';
import {
  Bug,
  Play,
  Terminal,
  FileText,
  Eraser,
  CircleAlert,
  ShieldCheck,
  Smartphone,
  Accessibility,
} from '@lucide/svelte';
import { only, type MockScenarioActions, type MockSection } from './types';
import { requestMockArchiveFailure, type ArchiveFailurePage } from './archiveFailurePreview';

type MockRightPanelInputMode = RightPanelInputMode | 'system';

export function settingsScenarios(
  { act, api }: MockScenarioActions,
  bridge: BridgeClient,
  executionEnvironments: ExecutionEnvironmentService,
  inputModePreference: {
    get: () => MockRightPanelInputMode;
    set: (mode: MockRightPanelInputMode) => void;
  },
): MockSection[] {
  function setUserInstructionsState(state: 'loading' | 'error') {
    settings.userInstructionsLoadState =
      state === 'error'
        ? { type: 'error', error: new Error('Mock 用户指令加载失败') }
        : { type: 'loading' };
  }

  async function setUserInstructionsScenario(source: 'none' | 'agentsMd' | 'override') {
    await bridge.rpc('i-mock/userInstructions/set', { source });
    // 设置 Store 只在打开设置页后绑定 Bridge；Mock 可能在此之前触发，需要先完成首次加载。
    await settings.ensureLoaded(bridge);
    await settings.reloadUserInstructions();
  }

  async function setSystemPermissionsMock(scenario: string) {
    await bridge.rpc('i-mock/systemPermissions/set', { scenario });
    // 系统权限页只在 Android 上可见，先切到 Android 才能打开。
    if (appPlatform.os !== 'android') appPlatform.set('android');
    appView.selectSettingsPage('system-permissions');
  }

  async function setTermuxIntegrationMock(scenario: string) {
    await bridge.rpc('i-mock/termuxIntegration/set', { scenario });
    // Termux 集成只在 Android 上显示。
    if (appPlatform.os !== 'android') appPlatform.set('android');
    appView.selectSettingsPage('execution');
  }

  /** 场景在手机操控页展示，开启总开关以便观察完整状态。 */
  async function setPhoneControlMock(scenario: string) {
    await bridge.rpc('i-mock/phoneControl/set', { scenario });
    // 手机操控的权限和通道只在 Android 上显示。
    if (appPlatform.os !== 'android') appPlatform.set('android');
    await bridge.rpc('i-platform/phoneControl/authorize', { authorized: true });
    appView.selectSettingsPage('device-use');
  }

  async function showMockSavedSshPassword() {
    const { profileId } = await bridge.rpc<{ profileId: string }>(
      'i-mock/sshStorage/previewSavedPassword',
    );
    await executionEnvironments.listProfiles();
    appView.openSshConnection(profileId, appView.sshConnection !== null);
  }

  async function showArchiveFailure(page: ArchiveFailurePage) {
    await bridge.rpc('i-mock/archive/prepare-failure', { page });
    requestMockArchiveFailure(page);
    appView.selectSettingsPage('archived');
  }

  return [
    {
      id: 'platform',
      tab: 'main',
      title: 'Platform',
      hint: m.mock_platform_hint(),
      entries: [
        { type: 'platformOptions', label: m.mock_platform_select(), options: PLATFORMS },
        {
          id: 'right-panel-input-mode',
          label: m.mock_right_panel_input_mode(),
          entries: (
            [
              ['system', m.mock_input_mode_system()],
              ['touch', m.mock_input_mode_touch()],
              ['pointer', m.mock_input_mode_pointer()],
              ['hybrid', m.mock_input_mode_hybrid()],
            ] as const
          ).map(([inputMode, label]) => ({
            label,
            pressed: () => inputModePreference.get() === inputMode,
            run: () => inputModePreference.set(inputMode),
          })),
        },
      ],
    },
    {
      id: 'settings',
      tab: 'settings',
      title: 'Settings',
      entries: [
        {
          label: m.mock_ssh_saved_password(),
          icon: Terminal,
          run: api('SSH saved password mock', showMockSavedSshPassword),
        },
        ...(
          [
            ['notInstalled', m.mock_termux_not_installed()],
            ['needsPermission', m.mock_termux_needs_permission()],
            ['denied', m.mock_termux_denied()],
            ['needsExternalApps', m.mock_termux_needs_external_apps()],
            ['ready', m.mock_termux_ready()],
          ] as const
        ).map(([scenario, label]) => ({
          label,
          icon: Terminal,
          run: api(`termux integration ${scenario}`, () => setTermuxIntegrationMock(scenario)),
        })),
        {
          label: 'Instructions Loading',
          icon: Play,
          iconClass: 'text-amber-500',
          run: () => setUserInstructionsState('loading'),
        },
        {
          label: 'Instructions Empty',
          icon: Eraser,
          run: () => void setUserInstructionsScenario('none'),
        },
        {
          label: 'AGENTS.md Active',
          icon: FileText,
          iconClass: 'text-emerald-500',
          run: () => void setUserInstructionsScenario('agentsMd'),
        },
        {
          label: 'Override Active',
          icon: CircleAlert,
          iconClass: 'text-amber-500',
          run: () => void setUserInstructionsScenario('override'),
        },
        {
          label: 'Instructions Error',
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: () => setUserInstructionsState('error'),
        },
      ],
    },
    {
      id: 'permissions',
      tab: 'settings',
      title: m.mock_group_permissions(),
      hint: m.local_adb_mock_hint(),
      entries: [
        {
          label: m.mock_adb_setup_guide(),
          icon: Terminal,
          run: api('ADB setup guide mock', () => setPhoneControlMock('adbWaitingForWireless')),
        },
        {
          label: m.mock_adb_pairing_required(),
          icon: Terminal,
          run: api('ADB pairing required mock', () => setPhoneControlMock('adbPairingRequired')),
        },
        ...(
          [
            ['fresh', m.mock_system_permissions_fresh()],
            ['denied', m.mock_system_permissions_denied()],
            ['allGranted', m.mock_system_permissions_all_granted()],
          ] as const
        ).map(([scenario, label]) => ({
          label,
          icon: ShieldCheck,
          run: api(`system permissions ${scenario}`, () => setSystemPermissionsMock(scenario)),
        })),
        {
          label: m.phone_control_history_title(),
          icon: Smartphone,
          run: () => {
            if (appPlatform.os !== 'android') appPlatform.set('android');
            appView.openPhoneControlHistory();
          },
        },
        {
          label: m.mock_android_privilege_unavailable(),
          icon: ShieldCheck,
          run: api('Shizuku unavailable mock', () => setPhoneControlMock('unavailable')),
        },
        {
          label: 'Shizuku · shell',
          icon: ShieldCheck,
          run: api('Shizuku shell mock', () => setPhoneControlMock('shizukuShell')),
        },
        {
          label: 'Shizuku · root',
          icon: ShieldCheck,
          run: api('Shizuku root mock', () => setPhoneControlMock('shizukuRoot')),
        },
        {
          label: 'Sui · root',
          icon: ShieldCheck,
          run: api('Sui root mock', () => setPhoneControlMock('suiRoot')),
        },
        {
          label: m.mock_adb_unsupported(),
          icon: ShieldCheck,
          run: api('ADB unsupported mock', () => setPhoneControlMock('adbUnsupported')),
        },
        {
          label: m.mock_accessibility_unsupported(),
          icon: Accessibility,
          run: api('Accessibility unsupported mock', () =>
            setPhoneControlMock('accessibilityUnsupported'),
          ),
        },
        {
          label: m.mock_accessibility_restricted(),
          icon: Accessibility,
          run: api('accessibility restricted mock', () =>
            setSystemPermissionsMock('accessibilityRestricted'),
          ),
        },
      ],
    },
    {
      id: 'archived',
      tab: 'settings',
      title: m.archived_sessions_title(),
      entries: [
        {
          label: m.archived_sessions_load_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.archived_sessions_load_failed(), () => showArchiveFailure('initial')),
        },
        {
          label: m.archived_sessions_load_more_failed(),
          icon: CircleAlert,
          iconClass: 'text-red-500',
          run: api(m.archived_sessions_load_more_failed(), () => showArchiveFailure('pagination')),
        },
      ],
    },
    {
      id: 'login',
      tab: 'settings',
      title: 'Login',
      entries: [
        { label: 'Toggle Login', icon: Bug, run: act(MockAction.ToggleAuth) },
        {
          label: 'Account: Needs Login',
          icon: Bug,
          iconClass: 'text-amber-500',
          run: act(MockAction.AccountNeedsLogin),
        },
        ...only(CHATGPT_PROVIDER_ENABLED, [
          {
            label: 'Account: Signed In',
            icon: Bug,
            iconClass: 'text-emerald-500',
            run: act(MockAction.AccountSignedIn),
          },
        ]),
        { label: 'Account: No Auth', icon: Bug, run: act(MockAction.AccountNoAuthRequired) },
        {
          label: 'Account: API Key',
          icon: Bug,
          iconClass: 'text-sky-500',
          run: act(MockAction.AccountApiKey),
        },
        ...only(CHATGPT_PROVIDER_ENABLED && isFeatureEnabled(BuildFeature.ChatGptLogin), [
          {
            label: 'Login Wait',
            icon: Bug,
            iconClass: 'text-amber-500',
            run: api('Login Wait', async () => {
              bridge.debugTrigger(MockAction.AccountNeedsLogin);
              await bridge.accountLogin('chatgptDeviceCode');
              appView.openModelProvider('openai');
            }),
          },
        ]),
      ],
    },
  ];
}
