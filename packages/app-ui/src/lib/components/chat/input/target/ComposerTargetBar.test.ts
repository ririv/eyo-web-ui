// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { readable } from 'svelte/store';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import type { ExecutionEnvironmentSelection } from '$lib/executionProviders/executionEnvironmentSelectionRepository';
import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from '$lib/executionProviders/executionEnvironmentService';
import * as m from '$lib/paraglide/messages.js';
import ComposerTargetBar from './ComposerTargetBar.svelte';
import ExecutionEnvironmentSelector from './ExecutionEnvironmentSelector.svelte';
import { appView } from '$lib/stores/appState.svelte';
import { appPlatform } from '$lib/stores/appPlatform.svelte';

it('执行环境抽屉退场后才打开设置，重复通知不会再次跳转', async () => {
  appPlatform.set('android');
  const target = document.body.appendChild(document.createElement('div'));
  using navigate = vi.spyOn(appView, 'selectSettingsPage').mockImplementation(() => {});
  const component = mount(ExecutionEnvironmentSelector, {
    target,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, {
        listConnectedExecutionProviders: () => [],
        selectedExecutionEnvironment: () => null,
      }],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, {
        profileSnapshot: readable([]), listProfiles: async () => [],
      }],
    ]),
  });
  try {
    const trigger = target.querySelector('button')!;
    flushSync(() => trigger.click());
    const gear = document.querySelector<HTMLButtonElement>(`button[aria-label="${m.execution_environment_configure()}"]`)!;
    const slide = gear.closest('[role="group"]')!.parentElement!;
    flushSync(() => gear.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(navigate).not.toHaveBeenCalled();
    slide.dispatchEvent(new Event('outroend'));
    slide.dispatchEvent(new Event('outroend'));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('execution');
  } finally {
    await unmount(component);
    target.remove();
  }
});

it('已选项目仍有环境入口，并且只列当前环境的项目', async () => {
  appPlatform.set('macos');
  const ssh = { environmentId: 'ssh:demo', displayName: 'Demo SSH', reconnect: { type: 'manual' } } as const;
  const environment = new SvelteMap<string, ExecutionEnvironmentSelection | null>([['next', null]]);
  const target = document.body.appendChild(document.createElement('div'));
  const onNewSessionIntentChange = vi.fn();
  const onQuickCreateProject = vi.fn();
  const component = mount(ComposerTargetBar, {
    target,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, {
        listConnectedExecutionProviders: () => [],
        selectedExecutionEnvironment: () => environment.get('next'),
      }],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, { profileSnapshot: readable([]) }],
    ]),
    props: {
      newSessionIntent: { type: 'project', projectId: 'local-project' },
      workspaces: [
        { id: 'local-project', name: 'Local project', path: '/project', environmentId: null },
        { id: 'ssh-project', name: 'SSH project', path: '/project', environmentId: ssh.environmentId },
      ],
      onNewSessionIntentChange,
      onQuickCreateProject,
    },
  });
  const trigger = (label: string, value: string) =>
    target.querySelector<HTMLButtonElement>(`button[aria-label="${label}：${value}"]`);
  const findRow = (name: string) =>
    [...document.body.querySelectorAll('button')].find((row) => row.textContent?.trim() === name);

  try {
    flushSync();
    expect(trigger(m.execution_environment_selector_label(), m.execution_environment_local())).not.toBeNull();
    const clear = target.querySelector<HTMLButtonElement>(`button[aria-label="${m.project_none()}"]`)!;
    expect(clear.parentElement?.textContent).toContain(m.project_none());
    expect(clear.hasAttribute('title')).toBe(false);
    clear.click();
    flushSync();
    expect(onNewSessionIntentChange).toHaveBeenCalledWith({ type: 'default' });
    expect(trigger(m.project_select(), 'Local project')?.getAttribute('aria-expanded')).toBe('false');

    trigger(m.project_select(), 'Local project')!.click();
    flushSync();
    expect(findRow('Local project')).toBeDefined();
    expect(findRow('SSH project')).toBeUndefined();
    const divider = document.querySelector('hr')!;
    const menuItems = [...divider.parentElement!.querySelectorAll('button, hr')];
    expect(menuItems.map((item) => item === divider ? 'divider' : item.textContent?.trim())).toEqual([
      'Local project', 'divider', m.project_quick_create(), m.project_none(),
    ]);
    expect(menuItems[2].querySelector('svg.lucide-plus')).not.toBeNull();
    expect(menuItems[3].querySelector('svg.lucide-x')).not.toBeNull();
    expect(menuItems[0].getAttribute('aria-checked')).toBe('true');
    expect(menuItems[0].querySelector('svg.text-accent')).not.toBeNull();
    expect(menuItems[0].classList.contains('bg-surface-selected')).toBe(false);
    expect(menuItems[3].getAttribute('aria-checked')).toBe('false');
    expect(menuItems[3].querySelector('svg.text-accent')).toBeNull();

    environment.set('next', ssh);
    flushSync();
    expect(trigger(m.execution_environment_selector_label(), 'Demo SSH')).not.toBeNull();
    expect(trigger(m.project_select(), m.project_none())).not.toBeNull();
    expect(target.querySelector(`button[aria-label="${m.project_none()}"]`)).toBeNull();
    expect(findRow('Local project')).toBeUndefined();
    const none = document.querySelector('[role="radiogroup"] [aria-checked="true"]');
    expect(none?.textContent?.trim()).toBe(m.project_none());
    expect(none?.querySelector('svg.text-accent')).not.toBeNull();
    expect(none?.classList.contains('bg-surface-selected')).toBe(false);
    findRow('SSH project')!.click();
    expect(onNewSessionIntentChange).toHaveBeenCalledWith({ type: 'project', projectId: 'ssh-project' });
    expect(environment.get('next')).toEqual(ssh);

    environment.set('next', { ...ssh, environmentId: 'ssh:empty' });
    flushSync();
    const emptyProjectMenu = trigger(m.project_select(), m.project_none())!;
    emptyProjectMenu.click();
    flushSync();
    expect(findRow('SSH project')).toBeUndefined();
    expect(document.querySelector('hr')).toBeNull();
    findRow(m.project_quick_create())!.click();
    flushSync();
    expect(onQuickCreateProject).toHaveBeenCalledOnce();
    expect(emptyProjectMenu.getAttribute('aria-expanded')).toBe('false');
  } finally {
    await unmount(component);
    target.remove();
  }
});
