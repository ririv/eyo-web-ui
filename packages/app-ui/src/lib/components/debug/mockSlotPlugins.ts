import {
  AppPluginCapability,
  UiSlot,
  type AppPluginDefinition,
  type RightPanelViewProps,
  type UiIcon,
  type UiRenderer,
} from '@ririv/app-plugin-runtime';
import * as m from '$lib/paraglide/messages.js';

export const MOCK_SLOT_DEMOS = [
  { id: UiSlot.ShellBackground, label: 'Background' },
  { id: UiSlot.MainContentBackground, label: 'Main Content Background' },
  { id: UiSlot.RightPanelContent, label: 'Right Panel' },
  { id: UiSlot.StartupVisual, get label() { return m.mock_startup_visual_slot(); } },
] as const;

export type MockSlotDemoId = (typeof MOCK_SLOT_DEMOS)[number]['id'];

function renderer<Props>(
  mount: (container: HTMLElement, props: Readonly<Props>) => HTMLElement,
): UiRenderer<Props> {
  return {
    mount(container, props) {
      const element = mount(container, props);
      container.append(element);
      return () => element.remove();
    },
  };
}

function element(tag: keyof HTMLElementTagNameMap, text: string, style: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  node.style.cssText = style;
  node.dataset.mockSlotDemo = text;
  return node;
}

const pluginIcon: UiIcon = renderer(() =>
  element(
    'span',
    '◇',
    'display:inline-flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:16px;',
  ),
);

function baseDefinition(
  id: MockSlotDemoId,
  apply: AppPluginDefinition['apply'],
  capabilities: readonly AppPluginCapability[] = [AppPluginCapability.UiSlots],
): AppPluginDefinition {
  return {
    id: mockSlotPluginId(id),
    version: '1.0.0',
    name: { en: `Mock ${id}`, zh: `Mock ${id}` },
    description: { en: `Show ${id}`, zh: `展示 ${id} 挂载点` },
    icon: pluginIcon,
    capabilities,
    apply,
  };
}

export function mockSlotPluginId(id: MockSlotDemoId): string {
  return `mock.ui-slot.${id}`;
}

export function createMockSlotPlugin(id: MockSlotDemoId): AppPluginDefinition {
  switch (id) {
    case UiSlot.StartupVisual:
      return baseDefinition(id, (ctx) => {
        ctx.uiSlots.register(ctx, {
          name: UiSlot.StartupVisual,
          id: UiSlot.StartupVisual,
          renderer: renderer(() => {
            const visual = document.createElement('button');
            visual.type = 'button';
            visual.className = 'grid size-full cursor-pointer place-content-center justify-items-center gap-4 focus-visible:outline-2 focus-visible:-outline-offset-4';
            visual.style.cssText = 'background:radial-gradient(ellipse at 50% 42%,#365777,#17273d 55%,#0c1324);color:#eff6ff;';
            visual.dataset.mockSlotDemo = id;
            visual.setAttribute('aria-label', m.mock_startup_visual_toggle_icon());
            visual.setAttribute('aria-pressed', 'false');
            const icon = element('span', '◇', 'font-size:64px;line-height:1;');
            icon.setAttribute('aria-hidden', 'true');
            visual.addEventListener('click', () => {
              const pressed = visual.getAttribute('aria-pressed') === 'true';
              visual.setAttribute('aria-pressed', String(!pressed));
              icon.textContent = pressed ? '◇' : '◆';
            });
            visual.append(
              icon,
              element('span', m.mock_startup_visual_slot(), 'font-weight:600;'),
            );
            return visual;
          }),
        });
      });
    case UiSlot.ShellBackground:
      return baseDefinition(
        id,
        (ctx) => {
          ctx.theme.registerTheme(ctx, {
            id: `${mockSlotPluginId(id)}.theme`,
            name: { en: 'Translucent background', zh: '半透明背景' },
            tokens: {
              light: { '--color-bg-primary': 'rgba(255,255,255,.82)' },
              dark: { '--color-bg-primary': 'rgba(9,9,11,.82)' },
            },
            autoEnable: true,
          });
          ctx.uiSlots.register(ctx, {
            name: id,
            id: `${mockSlotPluginId(id)}.view`,
            renderer: renderer(() =>
              element(
                'div',
                'shell.background',
                'position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding:20px;background:repeating-linear-gradient(135deg,rgba(139,92,246,.18) 0 18px,rgba(59,130,246,.12) 18px 36px);color:#7c3aed;font:700 12px system-ui;',
              ),
            ),
          });
        },
        [AppPluginCapability.Theme, AppPluginCapability.UiSlots],
      );
    case UiSlot.MainContentBackground:
      return baseDefinition(id, (ctx) => {
        ctx.uiSlots.register(ctx, {
          name: id,
          id: `${mockSlotPluginId(id)}.view`,
          renderer: renderer(() =>
            element(
              'div',
              'mainContent.background',
              'position:absolute;inset:0;background:rgba(139,92,246,.16);',
            ),
          ),
        });
      });
    case UiSlot.RightPanelContent:
      return baseDefinition(
        id,
        (ctx) => {
          const entryId = `${mockSlotPluginId(id)}.view`;
          const contributionId = `${mockSlotPluginId(id)}.panel`;
          ctx.uiSlots.register(ctx, {
            name: id,
            id: entryId,
            renderer: renderer<RightPanelViewProps>((_container, props) =>
              element(
                'section',
                `rightPanel.content\n\n工作区：${props.activeWorkspaceRoot ?? '未选择'}`,
                'box-sizing:border-box;width:100%;height:100%;padding:20px;background:rgba(139,92,246,.08);color:#4c1d95;font:600 13px/1.6 system-ui;white-space:pre-wrap;',
              ),
            ),
          });
          ctx.appContributions.register(ctx, {
            type: 'rightPanel',
            id: contributionId,
            title: { en: 'Slot demo', zh: '挂载点演示' },
            icon: pluginIcon,
            content: { name: id, entryId },
            allowMultiple: false,
          });
        },
        [AppPluginCapability.UiSlots, AppPluginCapability.AppContributions],
      );
  }
}
