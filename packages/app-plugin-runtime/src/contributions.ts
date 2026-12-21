import { Context, Service } from '@deepseek-ai/cordis';
import { AppPluginServiceKey, type AppContribution, type CommandContribution, type ImagePreviewContribution, type PreviewContribution, type RightPanelContribution, type TaskTrackAppearanceContribution } from './types';

type PreviewServices = {
  [Key in AppPluginServiceKey]: (
    Key extends typeof AppPluginServiceKey.ImagePreview ? ImagePreviewContribution : PreviewContribution
  ) & { readonly pluginId: string };
};

declare module '@deepseek-ai/cordis' {
  interface Context extends PreviewServices {
    appContributions: AppContributionService;
  }
}

type ContributionListener = () => void;

export class AppContributionService extends Service {
  private readonly contributions = new Map<string, AppContribution>();
  private readonly listeners = new Set<ContributionListener>();

  constructor(context: Context) {
    super(context, 'appContributions');
    const previewKeys = new Set<string>(Object.values(AppPluginServiceKey));
    context.on('internal/service', (name) => {
      if (previewKeys.has(name)) this.notify();
    });
  }

  register(owner: Context, contribution: AppContribution): void {
    if (contribution.type === 'preview') {
      const identity = owner.appPluginIdentity;
      if (!identity?.provides.includes(contribution.service)) {
        throw new Error(`应用插件未声明预览服务：${contribution.service}`);
      }
      if (contribution.service === AppPluginServiceKey.ImagePreview) {
        owner.provide(contribution.service, { ...contribution, pluginId: identity.pluginId });
      } else {
        owner.provide(contribution.service, { ...contribution, pluginId: identity.pluginId });
      }
      return;
    }
    owner.effect(
      () => {
        if (this.contributions.has(contribution.id)) {
          throw new Error(`应用贡献 ID 重复：${contribution.id}`);
        }
        if (contribution.type === 'taskTrackAppearance' && this.getTaskTrackAppearance()) {
          throw new Error('任务轨道外观已有提供方');
        }
        this.contributions.set(contribution.id, contribution);
        this.notify();

        return () => {
          if (this.contributions.get(contribution.id) !== contribution) return;
          this.contributions.delete(contribution.id);
          this.notify();
        };
      },
      `appContributions.register(${JSON.stringify(contribution.id)})`,
    );
  }

  getRightPanel(id: string): RightPanelContribution | null {
    const contribution = this.contributions.get(id);
    return contribution?.type === 'rightPanel' ? contribution : null;
  }

  listRightPanels(): RightPanelContribution[] {
    return [...this.contributions.values()].filter(
      (contribution): contribution is RightPanelContribution => contribution.type === 'rightPanel',
    );
  }

  getCommand(id: string): CommandContribution | null {
    const contribution = this.contributions.get(id);
    return contribution?.type === 'command' ? contribution : null;
  }

  getTaskTrackAppearance(): TaskTrackAppearanceContribution | undefined {
    return [...this.contributions.values()].find((entry) => entry.type === 'taskTrackAppearance');
  }

  getPreview<Key extends AppPluginServiceKey>(service: Key): PreviewServices[Key] | undefined {
    return this.ctx.get(service);
  }

  providesPreview(pluginId: string, service: AppPluginServiceKey): boolean {
    return this.ctx.get(service)?.pluginId === pluginId;
  }

  subscribe(listener: ContributionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
