export type LocalizedText = Readonly<{
  en: string;
  zh: string;
}>;

export type AppPluginBooleanConfigurationField = Readonly<{
  type: 'boolean';
  key: string;
  label: LocalizedText;
  description: LocalizedText;
  defaultValue: boolean;
}>;

/** 图片配置只保存来源，本地二进制由图片资源库持久保存。 */
export type AppPluginImageSource =
  | Readonly<{ type: 'none' }>
  | Readonly<{ type: 'url'; url: string }>
  | Readonly<{ type: 'local'; assetId: string; name: string }>;

export type AppPluginImageConfigurationField = Readonly<{
  type: 'image';
  key: string;
  label: LocalizedText;
  description: LocalizedText;
  defaultValue: AppPluginImageSource;
}>;

export type AppPluginConfigurationField =
  | AppPluginBooleanConfigurationField
  | AppPluginRangeConfigurationField
  | AppPluginImageConfigurationField;

export type AppPluginRangeConfigurationField = Readonly<{
  type: 'range';
  key: string;
  label: LocalizedText;
  description: LocalizedText;
  min: number;
  max: number;
  step: number;
  unit: string;
  defaultValue: number;
}>;

export type AppPluginConfigurationSchema = Readonly<{
  fields: readonly AppPluginConfigurationField[];
  removedKeys?: readonly string[];
  renamedKeys?: readonly Readonly<{ from: string; to: string }>[];
}>;

export type AppPluginConfigurationValue = boolean | number | AppPluginImageSource;
export type AppPluginConfiguration = Readonly<Record<string, AppPluginConfigurationValue>>;

/** 插件可能使用的宿主能力；声明用于检查、展示和加载规划，不代表注册必然成功。 */
export const AppPluginCapability = {
  Theme: 'theme',
  UiSlots: 'uiSlots',
  AppContributions: 'appContributions',
} as const;

export type AppPluginCapability = (typeof AppPluginCapability)[keyof typeof AppPluginCapability];

/** 应用插件之间共享的功能，区别于插件可以访问的宿主接口。 */
export const AppPluginServiceKey = {
  FilePreview: 'filePreview',
  ImagePreview: 'imagePreview',
  Office: 'office',
  Word: 'word',
  Excel: 'excel',
  PowerPoint: 'powerpoint',
} as const;
export type AppPluginServiceKey = (typeof AppPluginServiceKey)[keyof typeof AppPluginServiceKey];
export type AppPluginServiceProviders = Readonly<Partial<Record<AppPluginServiceKey, string>>>;

export const APP_PLUGIN_CAPABILITIES: readonly AppPluginCapability[] = Object.freeze(
  Object.values(AppPluginCapability),
);

/** 解析并冻结能力声明；未知能力和重复能力都属于无效清单。 */
export function parseAppPluginCapabilities(
  value: unknown,
  label = 'capabilities',
): readonly AppPluginCapability[] {
  if (!Array.isArray(value)) throw new Error(`${label} 必须是数组`);
  const supported = new Set<string>(APP_PLUGIN_CAPABILITIES);
  const result = value.map((capability, index) => {
    if (typeof capability !== 'string' || !supported.has(capability)) {
      throw new Error(`${label}[${index}] 不是受支持的插件能力`);
    }
    return capability as AppPluginCapability;
  });
  if (new Set(result).size !== result.length) throw new Error(`${label} 包含重复能力`);
  return Object.freeze(result);
}

export type WorkspacePreviewTarget =
  | Readonly<{ type: 'workspaceFile'; workspaceId: string; relativePath: string }>
  | Readonly<{ type: 'localFile'; path: string }>;

export type WorkspacePreviewOpenParams = Readonly<{
  target: WorkspacePreviewTarget;
}>;

export type WorkspacePreviewDescriptor = Readonly<{
  url: string;
  displayName: string;
  mimeType: string;
  kind: string;
  contextMode?: 'single-file' | 'directory';
  size: number | null;
  charset: string | null;
  etag: string | null;
  supportsRange: boolean;
}>;

export type FilePreviewRequest = Readonly<{
  file: Pick<WorkspacePreviewDescriptor, 'url' | 'displayName' | 'mimeType' | 'kind'>;
  fileName: string;
  intent: 'source' | 'preview';
  text: string | null;
  onNavigate?: (href: string) => void;
}>;

export interface WorkspacePluginApi {
  listFiles(params: Readonly<{ rootPath: string; maxEntries: number }>): Promise<string[]>;
  openPreview(params: WorkspacePreviewOpenParams): Promise<WorkspacePreviewDescriptor | null>;
}

export type RightPanelViewProps = {
  activeWorkspaceRoot: string | null;
  workspace: WorkspacePluginApi;
};

export type UiRenderContext = Readonly<{
  /** 宿主开始卸载当前挂载面时触发。 */
  signal: AbortSignal;
}>;

/** 释放事件监听器、框架实例和插件持有的其他界面资源。 */
export type UiDispose = () => void | Promise<void>;

/**
 * 与前端框架无关的界面挂载协议。
 *
 * `container` 由宿主创建和销毁，插件不能替换或移除它。插件可以直接操作
 * Light DOM、调用 `attachShadow()`、注册 Web Component，或挂载自己的框架。
 */
export type UiRenderer<Props = Record<string, never>> = Readonly<{
  mount(
    container: HTMLElement,
    props: Readonly<Props>,
    context: UiRenderContext,
  ): void | UiDispose | Promise<void | UiDispose>;
}>;

export type UiIconProps = Readonly<{
  size: number;
  className?: string;
}>;

export type UiIcon = UiRenderer<UiIconProps>;

/** app-ui 对插件公开的稳定界面挂载点。 */
export const UiSlot = {
  ShellBackground: 'shell.background',
  MainContentBackground: 'mainContent.background',
  RightPanelContent: 'rightPanel.content',
  StartupVisual: 'startup.visual',
} as const;

export const UI_SLOT_DEFINITIONS = [
  {
    name: UiSlot.ShellBackground,
    kind: 'list',
    purpose: '在应用内容下方渲染全窗口图片、Canvas、视频或其他动态背景。',
    props: [],
    constraints: [
      '挂载宿主覆盖整个窗口并位于应用内容下方。',
      '宿主和插件内容都不能接收指针事件。',
      '主题颜色使用 ctx.theme；只有可渲染背景内容放入此 Slot。',
    ],
  },
  {
    name: UiSlot.MainContentBackground,
    kind: 'list',
    purpose: '在应用主侧栏之外、当前主页面内容下方渲染可组合的背景层。',
    props: [],
    constraints: [
      '挂载宿主只覆盖主内容区域，不覆盖应用主侧栏；页面内部导航属于主内容。',
      '宿主和插件内容都不能接收指针事件。',
      '颜色应读取主题 Token；插件不能通过覆盖主题 Token 模拟背景层。',
    ],
  },
  {
    name: UiSlot.RightPanelContent,
    kind: 'keyed',
    purpose: '为右侧面板贡献一个由明确 Entry ID 选择的内容视图。',
    props: ['activeWorkspaceRoot: string | null', 'workspace: WorkspacePluginApi'],
    constraints: [
      '必须同时注册引用该 Entry ID 的 rightPanel 应用贡献。',
      '内容应填满宿主提供的可用宽度和高度。',
    ],
  },
  {
    name: UiSlot.StartupVisual,
    kind: 'keyed',
    purpose: '替换应用 Web 启动画面的全屏视觉。',
    props: [],
    constraints: [
      '条目 ID 固定为 startup.visual；同一时间只允许一个插件提供此视觉。',
      '视觉层铺满启动画面并可处理自身交互；宿主管理底部加载状态、失败提示和重试。',
      '宿主控制启动画面的离场过渡。',
      '从插件就绪且启动画面仍显示时生效；应用不等待插件，不替换原生启动画面。',
    ],
  },
] as const;

export type UiSlotDefinition = (typeof UI_SLOT_DEFINITIONS)[number];
export type UiSlotName = UiSlotDefinition['name'];
export type UiListSlotName = Extract<UiSlotDefinition, { kind: 'list' }>['name'];
export type UiKeyedSlotName = Extract<UiSlotDefinition, { kind: 'keyed' }>['name'];

/** 列表 Slot 条目的稳定身份；插件更新 Package 时身份保持不变。 */
export type UiListSlotEntryReference = Readonly<{
  pluginId: string;
  entryId: string;
}>;

/** 用户保存的列表 Slot 顺序。数组顺序就是渲染顺序。 */
export type UiListSlotOrder = Readonly<
  Partial<Record<UiListSlotName, readonly UiListSlotEntryReference[]>>
>;

export type UiListSlotEntry<Name extends UiListSlotName = UiListSlotName> = Readonly<{
  reference: UiListSlotEntryReference;
  registration: UiSlotRegistration<Name>;
}>;

export type UiListSlotMove = Readonly<{
  name: UiListSlotName;
  entry: UiListSlotEntryReference;
  toIndex: number;
}>;

export interface UiSlotPropsMap {
  [UiSlot.ShellBackground]: Record<string, never>;
  [UiSlot.MainContentBackground]: Record<string, never>;
  [UiSlot.RightPanelContent]: RightPanelViewProps;
  [UiSlot.StartupVisual]: Record<string, never>;
}

/** 插件向一个已声明 Slot 注册的框架无关界面条目。 */
export type UiSlotRegistration<Name extends UiSlotName = UiSlotName> = Name extends UiSlotName
  ? Readonly<{
      name: Name;
      id: Name extends typeof UiSlot.StartupVisual ? typeof UiSlot.StartupVisual : string;
      renderer: UiRenderer<UiSlotPropsMap[Name]>;
    }>
  : never;

export type UiSlotTarget<Name extends UiSlotName> = Readonly<{
  name: Name;
  entryId: string;
}>;

export type RightPanelContribution = Readonly<{
  type: 'rightPanel';
  id: string;
  title: LocalizedText;
  icon: UiIcon;
  content: UiSlotTarget<typeof UiSlot.RightPanelContent>;
  allowMultiple: boolean;
}>;

export type CommandContribution = Readonly<{
  type: 'command';
  id: string;
  title: LocalizedText;
  run(): Promise<void>;
}>;

/** 一条任务轨道只采用一位外观提供方，避免多个插件覆盖同一组状态色。 */
export type TaskTrackAppearanceContribution = Readonly<{
  type: 'taskTrackAppearance';
  id: string;
  create: import('@ririv/shared-kit').TaskTrackAppearance;
}>;

export type PreviewContribution = Readonly<{
  type: 'preview';
  id: string;
  service: Exclude<AppPluginServiceKey, typeof AppPluginServiceKey.ImagePreview>;
  renderer: UiRenderer<FilePreviewRequest>;
}>;

export type ImagePreviewContribution = Readonly<{
  type: 'preview';
  id: string;
  service: typeof AppPluginServiceKey.ImagePreview;
  View: import('svelte').Component<import('@ririv/shared-kit').ImagePreviewProps>;
}>;

export type AppContribution = RightPanelContribution | CommandContribution | TaskTrackAppearanceContribution
  | PreviewContribution | ImagePreviewContribution;

export type AppPluginDefinition = Readonly<{
  id: string;
  version: string;
  name: LocalizedText;
  description: LocalizedText;
  author?: string;
  icon: UiIcon;
  capabilities: readonly AppPluginCapability[];
  provides?: readonly AppPluginServiceKey[];
  requires?: readonly AppPluginServiceKey[];
  configuration?: AppPluginConfigurationSchema;
  apply: (context: import('@deepseek-ai/cordis').Context) => void | (() => void) | Promise<void | (() => void)>;
}>;

export type AppPluginManifest = Readonly<Omit<AppPluginDefinition, 'apply'>>;

export type AppPluginActivation = Readonly<{
  apply: AppPluginDefinition['apply'];
}>;

export type AppPluginPackageSource<Module = unknown> = Readonly<{
  type: 'package';
  manifest: AppPluginManifest;
  load: () => Promise<Module>;
  adapt: (module: Module) => AppPluginActivation;
}>;

export type AppPluginRuntimeState =
  | { type: 'inactive' }
  | { type: 'activating'; version: string }
  | { type: 'active'; version: string }
  | { type: 'deactivating'; version: string }
  | { type: 'failed'; version: string; error: Error };
