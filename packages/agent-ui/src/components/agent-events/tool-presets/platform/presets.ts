import {
  AppWindow, ArrowLeft, Cable, Camera, CodeXml, Focus, Gamepad2, Globe, Hand, Keyboard,
  ListTree, Monitor, MousePointer2, Network, Package, ScanText, ShieldCheck, Smartphone,
} from '@lucide/svelte';
import type { ClientToolCall } from '../../../../model/index.js';
import * as m from '../../../../paraglide/messages.js';
import type { CLIENT_TOOL_GROUP_SCOPE_CLASS } from '../../styles.js';
import { dimensionsField, inputField, platformToolArguments } from './fields.js';
import { channelField, phoneStatusFields } from './phoneStatus.js';
import {
  browserDebug, browserWindows, executionStatus, godotExportResult, godotLog, hideDetails,
  pageStructure, screenControls, summarize, waylandWindows, type DetailPreset,
} from './results.js';

type Action = { title: () => string; icon: typeof Globe; details: DetailPreset };
type Tool = Action & { actions?: ReadonlyMap<string, Action>; operationField?: 'format' };
type ToolGroup = {
  label: () => string;
  colorGroup: keyof typeof CLIENT_TOOL_GROUP_SCOPE_CLASS;
  tools: ReadonlyMap<string, Tool>;
};

const action = (title: Action['title'], icon: Action['icon'], details = hideDetails): Action =>
  ({ title, icon, details });
const group = (label: ToolGroup['label'], colorGroup: ToolGroup['colorGroup'], tools: Record<string, Tool>): ToolGroup =>
  ({ label, colorGroup, tools: new Map(Object.entries(tools)) });

const projectField = inputField('path', m.msg_platform_tool_project);
const capture = action(m.msg_platform_tool_screenshot, Camera);

const platformTools = new Map<string, ToolGroup>([
  ['in_app_browser', group(m.msg_platform_browser, 'browser', {
    webview: {
      ...action(m.msg_platform_browser_page, Globe),
      actions: new Map([
        ['navigate', action(m.msg_platform_browser_open, Globe, summarize([inputField('url', m.msg_platform_tool_url)]))],
        ['screenshot', capture],
      ]),
    },
    dom: {
      ...action(m.msg_platform_browser_controls, ScanText),
      actions: new Map([
        ['observe', action(m.msg_platform_browser_observe, ScanText, summarize([], pageStructure))],
        ['click', action(m.msg_platform_tool_click, MousePointer2)],
        ['fill', action(m.msg_platform_tool_text, Keyboard)],
        ['type', action(m.msg_platform_tool_text, Keyboard)],
        ['press', action(m.msg_platform_tool_press, Keyboard)],
        ['scroll', action(m.msg_platform_tool_scroll, Hand)],
      ]),
    },
    cdp: action(m.msg_platform_browser_debug, CodeXml, summarize([], browserDebug)),
    touch: {
      ...action(m.msg_platform_tool_touch, Hand),
      actions: new Map([
        ['tap', action(m.msg_platform_tool_click, MousePointer2)],
        ['scroll', action(m.msg_platform_tool_scroll, Hand)],
      ]),
    },
    owned_window: {
      ...action(m.msg_platform_browser_window, AppWindow),
      actions: new Map([
        ['observe', action(m.msg_platform_browser_window, AppWindow, summarize([], browserWindows))],
        ['screenshot', capture],
        ['tap', action(m.msg_platform_tool_click, MousePointer2)],
        ['back', action(m.msg_platform_tool_back, ArrowLeft)],
      ]),
    },
  })],
  ['wayland_display', group(m.msg_platform_wayland, 'display', {
    open: action(m.msg_platform_display_open, Monitor, summarize([inputField('title', m.msg_platform_tool_window_title)])),
    touch: action(m.msg_platform_tool_touch, Hand),
    windows: action(m.msg_platform_display_windows, AppWindow, summarize([], waylandWindows)),
    focus: action(m.msg_platform_display_focus, Focus),
    // 远程连接只显示主机与执行状态，不展示认证参数。
    remote_open: action(m.msg_platform_display_remote, Network,
      summarize([inputField('host', m.msg_platform_tool_host)], executionStatus)),
  })],
  ['phone_control', group(m.msg_platform_phone, 'device', {
    status: action(m.msg_platform_phone_status, ShieldCheck, summarize(phoneStatusFields)),
    select: action(m.msg_platform_phone_select, Smartphone, summarize([channelField], executionStatus)),
    pair_adb: action(m.msg_platform_phone_pair, Cable),
  })],
  ['android_screen', group(m.msg_platform_primary_screen, 'device', screenTools())],
  ['android_display', group(m.msg_platform_android_display, 'display', {
    open: action(m.msg_platform_display_open, Monitor, summarize([dimensionsField])),
    launch: action(m.msg_platform_display_launch, AppWindow),
    ...screenTools(),
  })],
  ['godot', group(() => 'Godot', 'development', {
    preview: action(m.msg_platform_godot_preview, Gamepad2, summarize([projectField], godotLog)),
    export: {
      ...action(m.msg_platform_godot_export, Package, summarize([projectField], godotExportResult)),
      operationField: 'format',
      actions: new Map([
        ['apk', action(m.msg_platform_godot_export_apk, Package, summarize([
          projectField, inputField('label', m.msg_platform_tool_app_name),
          inputField('package_id', m.msg_platform_tool_package),
        ], godotExportResult))],
        ['web', action(m.msg_platform_godot_export_web, Globe, summarize([projectField], godotExportResult))],
        ['pck', action(m.msg_platform_godot_export_pack, Package, summarize([projectField], godotExportResult))],
        ['source', action(m.msg_platform_godot_export_source, Package, summarize([projectField], godotExportResult))],
      ]),
    },
  })],
]);

function screenTools(): Record<string, Tool> {
  return {
    screenshot: capture,
    ui_tree: action(m.msg_platform_screen_controls, ListTree, summarize([dimensionsField], screenControls)),
    touch: {
      ...action(m.msg_platform_tool_touch, Hand),
      actions: new Map([
        ['tap', action(m.msg_platform_tool_click, MousePointer2)],
        ['swipe', action(m.msg_platform_tool_swipe, Hand)],
      ]),
    },
    key: action(m.msg_platform_tool_press, Keyboard),
  };
}

/** 只有已知的命名空间与工具名组合拥有平台预设。 */
export function platformToolPreset(data: ClientToolCall) {
  if (data.namespace === null) return null;
  const namespace = platformTools.get(data.namespace);
  const tool = namespace?.tools.get(data.tool);
  if (!namespace || !tool) return null;
  const operation = platformToolArguments(data)?.[tool.operationField ?? 'action'];
  const display = (typeof operation === 'string' && tool.actions?.get(operation)) || tool;
  return {
    icon: display.icon,
    title: display.title(),
    context: namespace.label(),
    colorGroup: namespace.colorGroup,
    details: display.details,
  };
}

export type PlatformToolPreset = NonNullable<ReturnType<typeof platformToolPreset>>;
