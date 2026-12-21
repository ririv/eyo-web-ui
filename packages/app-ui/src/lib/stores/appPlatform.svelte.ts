/**
 * 平台专属功能按具体平台区分，不按「手机 / 电脑」这类形态区分。
 * 例如 iOS 同样是手机，但受系统限制没有手机操控能力。
 */
export const PLATFORMS = ['android', 'ios', 'macos', 'windows', 'linux'] as const;
export type Platform = (typeof PLATFORMS)[number];

/**
 * 被操控机器的平台，取自 app-server initialize 返回的 platformOs。
 * 界面只是操控入口：连接远端 app-server 时，平台专属功能跟随远端机器，而不是界面所在设备。
 * 它不随执行环境（SSH、Termux）切换而改变；只有 Mock 会在运行中改写它，用来预览不同平台下的界面。
 */
class AppPlatformStore {
  #os = $state<string | null>(null);

  get os(): string {
    if (this.#os === null) throw new Error('app-server 尚未完成 initialize');
    return this.#os;
  }

  set(os: string) {
    this.#os = os;
  }

  /** 未声明平台的功能默认在所有平台可用。 */
  supports(platforms: readonly Platform[] | undefined): boolean {
    if (!platforms) return true;
    return (platforms as readonly string[]).includes(this.os);
  }
}

export const appPlatform = new AppPlatformStore();
