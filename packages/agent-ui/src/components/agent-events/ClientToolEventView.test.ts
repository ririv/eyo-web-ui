// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import ClientToolEventView from './ClientToolEventView.svelte';
import ImageViewer from '@ririv/plugin-image-preview/viewer';
import { agentUiHostContext } from '../../host.js';
import { ExecStatus, type ClientToolCall } from '../../model/index.js';
import { getLocale, setLocale } from '../../paraglide/runtime.js';
import { CLIENT_TOOL_GROUP_SCOPE_CLASS } from './styles.js';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null;
let originalLocale: ReturnType<typeof getLocale>;

beforeEach(() => {
  originalLocale = getLocale();
  void setLocale('zh', { reload: false });
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  host.remove();
  void setLocale(originalLocale, { reload: false });
});

function render(expanded: boolean) {
  const onToggle = vi.fn();
  component = mount(ClientToolEventView, {
    target: host,
    props: {
      data: {
        id: 'plugin-run',
        namespace: 'app_plugin',
        tool: 'run',
        status: ExecStatus.Success,
        presentation: {
          type: 'plugin',
          arguments: { pluginId: 'pet', packageId: 'pet@1', mode: 'run' },
          name: { en: 'Desktop pet', zh: '桌面宠物' },
        },
        output: JSON.stringify({
          type: 'running',
          name: { en: 'Desktop pet', zh: '桌面宠物' },
          html: '<button id="plugin-content">Do not execute</button>',
        }),
        imageUrls: [],
        durationMs: 84,
      },
      expanded,
      lineClass: '',
      onToggle,
    },
  });
  flushSync();
  return onToggle;
}

describe('动态插件工具记录', () => {
  it('不依赖插件运行时，保留历史名称和展开入口', () => {
    const onToggle = render(false);
    const header = host.querySelector<HTMLButtonElement>('button.chat-agent-event-row')!;
    expect(header.textContent).toContain('桌面宠物');
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('pre')).toBeNull();
    header.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('展开后保留参数和结果，只按文本渲染插件返回的 HTML', () => {
    render(true);
    const details = [...host.querySelectorAll('pre')].map((element) => element.textContent);
    expect(details[0]).toContain('pet@1');
    expect(JSON.parse(details[1]!)).toMatchObject({
      html: '<button id="plugin-content">Do not execute</button>',
    });
    expect(host.querySelector('#plugin-content')).toBeNull();
    expect(host.querySelector('iframe')).toBeNull();
  });
});

function renderScreenshot(expanded: boolean, overrides: Partial<ClientToolCall> = {}) {
  const src = 'data:image/png;base64,iVBORw0KGgo=';
  const onToggle = vi.fn();
  component = mount(ClientToolEventView, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn(), imagePreview: () => ImageViewer }),
    props: {
      data: {
        id: 'screenshot',
        namespace: 'android_screen',
        tool: 'screenshot',
        status: ExecStatus.Success,
        presentation: { type: 'generic', arguments: {} },
        output: '{"width":420,"height":280}',
        imageUrls: [src],
        durationMs: 40,
        ...overrides,
      },
      expanded,
      lineClass: '',
      onToggle,
    },
  });
  flushSync();
  return { src, onToggle };
}

it('平台截图的预设只展示图片，画面尺寸仍可从原始结果查看', () => {
  const rawOutput = [{ type: 'inputText', text: '{"width":420,"height":280}' }];
  renderScreenshot(true, { rawOutput });
  const items = [...host.querySelectorAll('button.chat-agent-event-row, pre, img')];
  expect(items.map((item) => item.tagName)).toEqual(['BUTTON', 'IMG']);
  expect(items[0]?.textContent).toMatch(/手机主屏\s*·\s*截取画面/);
  expect(items[0]?.querySelector('.lucide-camera')).not.toBeNull();
  expect(host.firstElementChild?.classList.contains(CLIENT_TOOL_GROUP_SCOPE_CLASS.device)).toBe(true);
  expect(host.querySelector('.tool-detail-card')).toBeNull();
  expect(items[0]?.querySelector('.text-text-tertiary')).toBeNull();
  const action = host.querySelector<HTMLButtonElement>('button[aria-label="查看参数和结果"]')!;
  flushSync(() => action.click());
  const result = document.querySelector('[role="dialog"] section[aria-label="结果"] pre');
  expect(JSON.parse(result!.textContent!)).toEqual({ width: 420, height: 280 });
});

it('不匹配的平台命名空间沿用通用工具标题和原有详情', () => {
  renderScreenshot(true, { namespace: 'other' });
  const items = [...host.querySelectorAll('button.chat-agent-event-row, pre, img')];
  expect(items.map((item) => item.tagName)).toEqual(['BUTTON', 'PRE', 'PRE', 'IMG']);
  expect(items[0]?.textContent).toContain('other.screenshot');
  expect(items[1]?.textContent).toBe('{}');
  expect(JSON.parse(items[2].textContent!)).toEqual({ width: 420, height: 280 });
});

it('配对预设保留失败状态，不展示配对码或可能含密钥的输出', () => {
  renderScreenshot(true, {
    namespace: 'phone_control',
    tool: 'pair_adb',
    status: ExecStatus.Failed,
    presentation: { type: 'generic', arguments: { code: '123456' } },
    output: '{"private":"test-token"}',
    imageUrls: [],
  });
  expect(host.querySelector('.chat-agent-event-row')?.textContent).toContain('配对 ADB');
  expect(host.querySelector('[aria-label="执行失败"]')).not.toBeNull();
  expect(host.textContent).not.toContain('123456');
  expect(host.textContent).not.toContain('test-token');
  expect(host.querySelector('.chat-agent-event-row[aria-expanded]')).toBeNull();
});

it.each([
  ['android_screen', 'touch', { action: 'tap', x: 0.5, y: 0.5 }],
  ['android_display', 'key', { keyCode: 4 }],
  ['wayland_display', 'focus', { windowId: 10 }],
  ['in_app_browser', 'dom', { action: 'fill', text: 'hidden text' }],
] as const)('%s.%s 只保留动作行，不显示参数和执行回执', (namespace, tool, args) => {
  renderScreenshot(true, {
    namespace, tool, presentation: { type: 'generic', arguments: args },
    output: '{"ok":true}', imageUrls: [],
  });
  expect(host.querySelector('.chat-agent-event-row')).not.toBeNull();
  expect(host.querySelector('[aria-expanded], dl, pre')).toBeNull();
  expect(host.textContent).not.toMatch(/hidden text|"ok"/);
});

it('Wayland 的窗口列表只显示窗口名称和焦点状态，不暴露编号或远程状态', () => {
  renderScreenshot(true, {
    namespace: 'wayland_display', tool: 'windows', imageUrls: [],
    output: '当前图形窗口：[{"windowId":999,"title":"Demo","focused":true}]；远端图形会话：{"internal":"hidden"}',
  });
  expect(host.querySelector('dd')?.textContent).toBe('1');
  const list = host.querySelector('section[aria-label="窗口列表"] ul');
  expect(list?.textContent).toMatch(/Demo\s*前台/);
  expect(host.textContent).not.toMatch(/999|internal|hidden/);
  expect(host.querySelector('pre')).toBeNull();
});

it('Godot 运行日志可以展开，日志本身不会被当作 HTML', () => {
  renderScreenshot(true, {
    namespace: 'godot', tool: 'preview', imageUrls: [],
    output: 'Godot 已在当前会话的 Android 副屏进入主循环。\n\n<main>场景已加载</main>',
  });
  const result = host.querySelector('section[aria-label="运行日志"]');
  expect(result?.textContent).toContain('<main>场景已加载</main>');
  expect(result?.querySelector('main')).toBeNull();
});

it('控件树只列出可见文字，保留数量和截断提示', () => {
  renderScreenshot(true, {
    namespace: 'android_display', tool: 'ui_tree', imageUrls: [],
    output: '{"nodes":[{"role":"Button","description":"继续","bounds":[10,20,30,40]},{"role":"View"}],"truncated":true}',
  });
  expect(host.querySelector('dd')?.textContent).toBe('2');
  expect(host.querySelector('section[aria-label="可见控件文字"] li')?.textContent?.trim()).toBe('继续');
  expect(host.textContent).toContain('仅显示部分列表');
  expect(host.textContent).not.toMatch(/bounds|Button|View/);
});

it('工具行不接管右键、长按或旧快捷键，点按仍展开预设', () => {
  const { onToggle } = renderScreenshot(false, {
    presentation: { type: 'generic', arguments: { resolution: 'small' } },
  });
  const row = host.querySelector<HTMLButtonElement>('button.chat-agent-event-row')!;
  vi.useFakeTimers();
  try {
    const rightClick = new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true });
    const shortcut = new KeyboardEvent('keydown', {
      key: 'F10', shiftKey: true, bubbles: true, cancelable: true,
    });
    const touch = (type: string) => Object.assign(new MouseEvent(type, { bubbles: true }),
      { pointerType: 'touch', pointerId: 1, isPrimary: true });
    flushSync(() => {
      row.dispatchEvent(rightClick);
      row.dispatchEvent(shortcut);
      row.dispatchEvent(touch('pointerdown'));
      vi.advanceTimersByTime(450);
      row.dispatchEvent(touch('pointerup'));
    });
    expect(rightClick.defaultPrevented).toBe(false);
    expect(shortcut.defaultPrevented).toBe(false);
    expect(document.querySelector('[role="menu"], [role="dialog"]')).toBeNull();
    expect(row.hasAttribute('aria-haspopup')).toBe(false);
    row.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('预设工具的行尾图标直接打开参数面板，不触发展开', () => {
  const { onToggle } = renderScreenshot(false, {
    tool: 'touch', imageUrls: [],
    presentation: { type: 'generic', arguments: { action: 'tap', x: 0.5 } },
    output: '回执摘要',
    rawOutput: [{ type: 'inputText', text: '仅结果' }],
  });
  const action = host.querySelector<HTMLButtonElement>('button[aria-label="查看参数和结果"]')!;
  expect(action.querySelector('.lucide-code-xml')).not.toBeNull();
  expect(action.closest('.agent-event-arguments-slot')).not.toBeNull();
  expect(action.closest('.agent-event-header')?.hasAttribute('data-arguments-swipe')).toBe(false);
  expect(action.closest('.chat-agent-event-row')).toBeNull();
  expect(host.querySelector('button.chat-agent-event-row')).toBeNull();
  flushSync(() => action.click());
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(JSON.parse(dialog.querySelector('pre')!.textContent!)).toEqual({ action: 'tap', x: 0.5 });
  expect(dialog.querySelector('section[aria-label="结果"]')?.textContent).toContain('仅结果');
  expect(onToggle).not.toHaveBeenCalled();
});

it('收起工具详情时也隐藏截图，标题仍可展开', () => {
  const { onToggle } = renderScreenshot(false);
  expect(host.querySelector('img')).toBeNull();
  const row = host.querySelector<HTMLButtonElement>('button.chat-agent-event-row')!;
  expect(row.ariaExpanded).toBe('false');
  row.click();
  expect(onToggle).toHaveBeenCalledOnce();
});

it('可在工具详情查看截图；减少动态效果时立即关闭大图', () => {
  const motionPreference = vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
  const { src, onToggle } = renderScreenshot(true);
  const image = host.querySelector('.selectable-content img') as HTMLImageElement;
  const thumbnail = image.closest('button')!;
  expect(image.getAttribute('src')).toBe(src);
  expect(image.classList.contains('max-h-32')).toBe(true);
  expect(image.classList.contains('max-w-full')).toBe(true);
  expect(thumbnail.classList.contains('max-w-[min(100%,11rem)]')).toBe(true);
  expect([...host.querySelectorAll('button.chat-agent-event-row, pre, img')].map(
    (item) => item.tagName,
  )).toEqual(['BUTTON', 'IMG']);

  flushSync(() => thumbnail.click());
  const viewer = document.querySelector('[role="dialog"]')!;
  expect(viewer.querySelector('img')?.getAttribute('src')).toBe(src);
  expect(viewer.querySelector('img')?.classList.contains('max-h-32')).toBe(false);
  expect(image.style.visibility).toBe('hidden');
  expect(onToggle).not.toHaveBeenCalled();

  try {
    flushSync(() => viewer.querySelector<HTMLButtonElement>('button')!.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(host.querySelector('img')).toBe(image);
    expect(image.style.visibility).toBe('');
    expect(onToggle).not.toHaveBeenCalled();
  } finally {
    motionPreference.mockRestore();
  }
});
