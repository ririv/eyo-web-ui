// @vitest-environment jsdom
import { AppPluginRuntime, AppPluginServiceKey, createApplicationPluginManager } from '@ririv/app-plugin-runtime';
import { betterOfficePreviewManifest } from '@ririv/plugin-file-preview/betteroffice-manifest';
import { imagePreviewManifest } from '@ririv/plugin-image-preview/manifest';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { expect, it, vi } from 'vitest';
import { appPluginCatalog, appPluginServiceProviders } from './appPluginCatalog';
import { isReleaseAppPlugin } from './appPluginAvailability';

const betterOffice = betterOfficePreviewManifest.id;
const { Office, Word, Excel, PowerPoint, FilePreview, ImagePreview } = AppPluginServiceKey;
const services = [Office, Word, Excel, PowerPoint] as const;
const releasePlugins = appPluginCatalog.filter(({ package: pkg }) => isReleaseAppPlugin(pkg.manifest.id));

function createRuntime() {
  return new AppPluginRuntime(createThemeRuntime());
}

it('正式版不注册文件浏览器，保留独立的图片、文件和 Office 预览', async () => {
  const runtime = createRuntime();
  const manager = createApplicationPluginManager({
    runtime, bundled: releasePlugins, providers: appPluginServiceProviders,
    storage: { read: async () => null, replace: async () => {} },
  });
  try {
    await manager.start();
    expect(appPluginCatalog.map(({ package: pkg }) => pkg.manifest.id)).not.toContain('infinity.git');
    expect(runtime.contributions.getPreview(ImagePreview)).toMatchObject({ id: imagePreviewManifest.id, View: expect.any(Function) });
    await manager.setEnabled(imagePreviewManifest.id, false);
    expect(runtime.contributions.getPreview(ImagePreview)).toBeUndefined();
    expect(runtime.contributions.getPreview(FilePreview)).toBeDefined();
    expect(runtime.contributions.getPreview(Office)).toBeDefined();
    await manager.setEnabled(imagePreviewManifest.id, true);
    expect(runtime.contributions.getPreview(ImagePreview)?.id).toBe(imagePreviewManifest.id);
  } finally {
    await runtime.dispose();
  }
});

it('正式版默认只由 BetterOffice 提供四项 Office 能力，停用不影响文件预览', async () => {
  const runtime = createRuntime();
  const manager = createApplicationPluginManager({
    runtime, bundled: releasePlugins, providers: appPluginServiceProviders,
    storage: { read: async () => null, replace: async () => {} },
  });
  try {
    await manager.start();
    expect(manager.list().find(({ manifest }) => manifest.id === betterOffice)?.activation).toBe('enabled');
    for (const service of services) {
      expect(appPluginCatalog.filter(({ package: pkg }) => pkg.manifest.provides?.some((key) => key === service))
        .map(({ package: pkg }) => pkg.manifest.id)).toEqual([betterOffice]);
      expect(appPluginServiceProviders[service]).toBe(betterOffice);
      expect(runtime.contributions.getPreview(service)?.id).toBe(service === Office ? betterOffice : `${betterOffice}.${service}`);
    }

    await manager.setEnabled(betterOffice, false);
    for (const service of services) expect(runtime.contributions.getPreview(service)).toBeUndefined();
    expect(runtime.contributions.getPreview(FilePreview)).toBeDefined();

    await manager.setEnabled(betterOffice, true);
    expect(runtime.contributions.getPreview(Office)?.id).toBe(betterOffice);
  } finally {
    await runtime.dispose();
  }
});

it('保留同服务提供方替换确认、失败回滚和依赖重新绑定', async () => {
  const runtime = createRuntime();
  const alternative = 'test.office-preview';
  const applyWordConsumer = vi.fn();
  let fail = false;
  const manager = createApplicationPluginManager({
    runtime,
    bundled: [...releasePlugins, {
      defaultActivation: 'enabled',
      package: {
        manifest: {
          ...betterOfficePreviewManifest,
          id: 'test.word-consumer',
          provides: [],
          requires: [Word],
        },
        async load() {
          return { apply(context) { applyWordConsumer(context.word.id); } };
        },
      },
    }, {
      defaultActivation: 'disabled',
      package: {
        manifest: { ...betterOfficePreviewManifest, id: alternative },
        async load() {
          return { apply(context) {
            for (const service of services) {
              context.appContributions.register(context, {
                id: `${alternative}.${service}`, type: 'preview', service, renderer: { mount() {} },
              });
            }
          } };
        },
      },
    }],
    providers: appPluginServiceProviders,
    storage: { read: async () => null, replace: async () => { if (fail) throw new Error('写入失败'); } },
  });
  const activeOffice = () => runtime.contributions.getPreview(Office)?.id;
  try {
    await manager.start();
    expect(manager.replacementsFor(alternative).map(({ id }) => id)).toEqual([betterOffice]);
    await expect(manager.setEnabled(alternative, true)).rejects.toThrow('替换同服务提供方前必须确认');
    expect(activeOffice()).toBe(betterOffice);

    fail = true;
    await expect(manager.setEnabled(alternative, true, [betterOffice])).rejects.toThrow('写入失败');
    expect(activeOffice()).toBe(betterOffice);

    fail = false;
    await manager.setEnabled(alternative, true, [betterOffice]);
    expect(activeOffice()).toBe(`${alternative}.${Office}`);
    await vi.waitFor(() => expect(applyWordConsumer).toHaveBeenLastCalledWith(`${alternative}.${Word}`));
    expect(runtime.contributions.getPreview(FilePreview)).toBeDefined();
  } finally {
    await runtime.dispose();
  }
});
