// @vitest-environment jsdom
import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import McpElicitationCard from './McpElicitationCard.svelte';
import { REQUEST_SINGLE_LINE_FIELD_CLASS } from './requestCardStyles.js';

async function renderForm(required: boolean) {
  const target = document.createElement('div');
  document.body.append(target);
  const onSubmit = vi.fn();
  const component = mount(McpElicitationCard, {
    target,
    props: {
      pending: {
        serverName: 'Docs', requestId: 'test', message: 'Choose a format.',
        schema: {
          type: 'object', required: required ? ['format'] : [],
          properties: {
            filename: { type: 'string', title: 'File name' },
            format: { type: 'string', title: 'Format', enum: ['Markdown', 'PDF'] },
            copies: { type: 'integer', title: 'Copies', description: 'Number of copies' },
            scale: { type: 'number', title: 'Scale' },
          },
        },
      },
      viewportHeight: 762,
      onCancel: vi.fn(),
      onSubmit,
      onOpenAuthorizationUrl: vi.fn(),
    },
  });
  await tick();
  const trigger = target.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  const submit = Array.from(target.querySelectorAll('button')).find((button) => button.textContent?.includes('Allow'))!;
  async function openChoices() {
    trigger.click();
    await tick();
    const menu = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    return Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
  }
  async function dispose() {
    await unmount(component);
    target.remove();
  }
  return { target, trigger, submit, onSubmit, openChoices, dispose };
}

it('必填下拉的占位文字不进入菜单，可用键盘选择并提交', async () => {
  const { target, trigger, submit, onSubmit, openChoices, dispose } = await renderForm(true);
  try {
    const filename = target.querySelector('input')!;
    for (const className of REQUEST_SINGLE_LINE_FIELD_CLASS.split(' ')) {
      expect(trigger.classList.contains(className)).toBe(true);
      expect(filename.classList.contains(className)).toBe(true);
    }
    expect(trigger.classList.contains('bg-surface-input')).toBe(false);
    expect(trigger.labels?.[0]?.textContent).toBe('Format *');
    expect(trigger.textContent).toContain('Select...');
    expect(submit.disabled).toBe(true);
    const choices = await openChoices();
    expect(choices.map((choice) => choice.textContent?.trim())).toEqual(['Markdown', 'PDF']);
    await vi.waitFor(() => expect(document.activeElement).toBe(choices[0]));
    choices[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(choices[1]);
    choices[1].click();
    await tick();
    expect(trigger.textContent).toContain('PDF');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(submit.disabled).toBe(false);
    submit.click();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ format: 'PDF' });

    trigger.click();
    await tick();
    const selected = document.getElementById(trigger.getAttribute('aria-controls')!)
      ?.querySelector('[aria-checked="true"]');
    expect(selected?.textContent).toContain('PDF');
    await vi.waitFor(() => expect(document.activeElement).toBe(selected));
    selected?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await tick();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  } finally {
    await dispose();
  }
});

it('整数与小数使用各自的输入提示，份数不接受小数部分', async () => {
  const { target, submit, onSubmit, dispose } = await renderForm(false);
  try {
    const copies = target.querySelector<HTMLInputElement>('input[id$="-copies"]')!;
    const scale = target.querySelector<HTMLInputElement>('input[id$="-scale"]')!;
    const hint = (input: HTMLInputElement) => input.getAttribute('aria-describedby')
      ?.split(' ').map((id) => document.getElementById(id)?.textContent).join(' ');
    expect(copies.labels?.[0]?.textContent).toBe('Copies');
    expect(hint(copies)).toContain('Number of copies');
    expect(copies.placeholder).toBe('Enter an integer.');
    expect(scale.placeholder).toContain('Decimals are allowed.');
    expect(target.textContent).not.toContain('Enter an integer.');

    for (const input of [copies, scale]) {
      input.value = '1.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await tick();
    expect(submit.disabled).toBe(true);
    expect(copies.getAttribute('aria-invalid')).toBe('true');
    expect(copies.labels?.[0]?.parentElement?.textContent).toContain('Must be an integer');
    expect(hint(copies)).toContain('Must be an integer');
    expect(scale.getAttribute('aria-invalid')).toBe('false');
    copies.value = '2';
    copies.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(submit.disabled).toBe(false);
    expect(copies.getAttribute('aria-invalid')).toBe('false');
    expect(target.textContent).not.toContain('Must be an integer');
    submit.click();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ copies: 2, scale: 1.5 });
  } finally {
    await dispose();
  }
});

it('可选下拉显式提供不选择，清空后不提交该字段', async () => {
  const { trigger, submit, onSubmit, openChoices, dispose } = await renderForm(false);
  try {
    expect(trigger.textContent).toContain('Select...');
    const initial = await openChoices();
    expect(initial.map((choice) => choice.textContent?.trim())).toEqual(['No selection', 'Markdown', 'PDF']);
    initial[1].click();
    await tick();
    expect(trigger.textContent).toContain('Markdown');

    const choices = await openChoices();
    choices[0].click();
    await tick();
    expect(trigger.textContent).toContain('No selection');
    expect(submit.disabled).toBe(false);
    submit.click();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({});
  } finally {
    await dispose();
  }
});
