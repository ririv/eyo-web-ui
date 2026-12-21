import { textInputSurface, type TextInputKind } from '$lib/bridge/systemTextInput';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';

type Field = HTMLInputElement | HTMLTextAreaElement;
type FieldOptions = {
  title?: string;
  kind?: TextInputKind;
  confirmText?: string;
  onConfirmed?: (value: string) => void;
};

/** 网页继续使用原字段；移动宿主只在用户确认后把新值提交给原字段的监听器。 */
export function systemTextInput(field: Field, initial: FieldOptions = {}) {
  const surface = textInputSurface();
  if (surface.type === 'browser') return;
  const request = surface.request;

  let options = initial;
  const lifetime = new AbortController();
  let opening = false;
  field.readOnly = true;
  field.setAttribute('aria-haspopup', 'dialog');

  async function open() {
    if (opening || field.disabled) return;
    const { onConfirmed } = options;
    const kind = options.kind ?? (field instanceof HTMLTextAreaElement ? 'multiline'
      : field.type === 'password' ? 'password'
      : field.type === 'url' ? 'url' : 'text');
    const title = options.title || field.getAttribute('aria-label') ||
      field.labels?.[0]?.textContent?.trim() || field.placeholder || m.common_edit();
    opening = true;
    try {
      const result = await request({
        title, kind, value: field.value, placeholder: field.placeholder, message: '',
        confirmText: options.confirmText ?? m.common_confirm(),
        cancelText: m.common_cancel(), validation: 'allowEmpty',
      });
      if (lifetime.signal.aborted || field.disabled || result.type === 'cancelled') return;
      if (field.value !== result.value) {
        field.value = result.value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
      onConfirmed?.(result.value);
    } catch {
      if (!lifetime.signal.aborted) sharedMessageStore.error(m.system_text_input_failed());
    } finally {
      opening = false;
    }
  }

  function activate(event: Event) {
    event.preventDefault();
    void open();
  }
  function onKeydown(event: Event) {
    if (!(event instanceof KeyboardEvent) || event.isComposing ||
        (event.key !== 'Enter' && event.key !== ' ')) return;
    event.stopImmediatePropagation();
    activate(event);
  }
  field.addEventListener('click', activate);
  field.addEventListener('keydown', onKeydown, true);
  return {
    update(next: FieldOptions) { options = next; },
    destroy() {
      lifetime.abort();
      field.removeEventListener('click', activate);
      field.removeEventListener('keydown', onKeydown, true);
    },
  };
}
