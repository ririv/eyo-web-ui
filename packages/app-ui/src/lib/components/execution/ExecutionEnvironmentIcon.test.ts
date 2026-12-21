// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { sshIconUrl } from '@ririv/icons';
import ExecutionEnvironmentIcon from './ExecutionEnvironmentIcon.svelte';

it('SSH 使用专属的错位双箭头图标', async () => {
  const target = document.createElement('div');
  const view = mount(ExecutionEnvironmentIcon, {
    target, props: { environment: { type: 'ssh', profileId: 'demo' } },
  });
  try {
    flushSync();
    expect(target.firstElementChild?.getAttribute('style')).toContain(sshIconUrl);
  } finally {
    await unmount(view);
  }
});
