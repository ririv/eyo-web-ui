<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  import { ChevronRight } from '@lucide/svelte';
  import { highlightShellCommand } from '@ririv/agent-ui';
  import {
    type createFloatingInteractionForm,
    floatingInteractionFields,
  } from '$lib/components/chat/interaction/floatingInteractionForm';
  import * as m from '$lib/paraglide/messages.js';

  let { form }: { form: ReturnType<typeof createFloatingInteractionForm> } = $props();
  let values = $state<Record<string, unknown>>({});
  let pending = $state(false);
  let failed = $state(false);
  let page = $state(0);
  let commandOpen = $state(false);
  let scroller: HTMLDivElement;
  const body = $derived(form.presentation.body);
  const command = $derived(form.presentation.command);
  const highlighted = $derived(command && commandOpen ? highlightShellCommand(command.text) : null);
  const pages = $derived(body.type === 'questionnaire' ? body.pages : null);
  const footerToggle = $derived(body.type === 'form' ? body.footerToggle : null);
  const visibleFields = $derived(body.type === 'form' ? body.fields : body.pages[page]!.fields);
  const submittedValues = $derived({
    ...Object.fromEntries(floatingInteractionFields(body).flatMap((field) =>
      field.type === 'text' ? [[field.id, field.initial]] : [],
    )),
    ...values,
  });
  const actions = $derived(
    pages && page < pages.length - 1
      ? form.presentation.actions.filter((action) => action.type !== 'submit')
      : form.presentation.actions,
  );

  function showPage(next: number) {
    page = next;
    scroller.scrollTop = 0;
  }

  function selected(id: string): string[] {
    const selection = values[id];
    return Array.isArray(selection) ? selection : [];
  }

  async function respond(id: string) {
    if (pending) return;
    pending = true;
    failed = false;
    try {
      await form.respond(id, submittedValues);
    } catch {
      failed = true;
    } finally {
      pending = false;
    }
  }
</script>

<strong>{form.presentation.title}</strong>
<div bind:this={scroller} class="flex max-h-52 flex-col gap-2 overflow-y-auto">
  {#each form.presentation.details as detail}
    <p class="break-words text-text-secondary">{detail}</p>
  {/each}
  {#if command}
      <details class="group text-xs text-text-secondary" ontoggle={(event) => (commandOpen = event.currentTarget.open)}>
        <summary class="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 pr-2 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={14} class="transition-transform group-open:rotate-90 motion-reduce:transition-none" />
          {commandOpen ? m.floating_chat_command_collapse() : m.floating_chat_command_expand()}
        </summary>
        {#if commandOpen}
          <pre class="rounded-xl bg-[var(--color-code-background)] px-3 py-2.5 font-mono leading-[1.6] break-all whitespace-pre-wrap text-[var(--color-code-foreground)]">{#if highlighted?.type === 'highlighted'}<code class="hljs !bg-transparent !p-0">{@html highlighted.html}</code>{:else}{command.text}{/if}</pre>
          {#if command.cwd}
            <p class="mt-1 break-all">{m.floating_chat_command_directory({ path: command.cwd })}</p>
          {/if}
        {/if}
      </details>
  {/if}
  {#each visibleFields as field (field.id)}
    {#if field.type === 'choice' || field.type === 'multiple'}
      <fieldset class="flex flex-col gap-1">
        <legend>{field.label}</legend>
        {#if field.help}<span class="text-text-muted">{field.help}</span>{/if}
        {#each field.options as option (option.value)}
          {@const choice = field.type === 'choice'}
          <label class="flex gap-1.5">
            <input
              type={choice ? 'radio' : 'checkbox'}
              name={`${form.presentation.key}:${field.id}`}
              checked={choice ? values[field.id] === option.value : selected(field.id).includes(option.value)}
              onchange={(event) => {
                values[field.id] = choice ? option.value : event.currentTarget.checked
                  ? [...selected(field.id), option.value]
                  : selected(field.id).filter((value) => value !== option.value);
              }}
            />
            <span>{option.label}{#if option.description}<span class="block text-text-muted">{option.description}</span>{/if}</span>
          </label>
        {/each}
      </fieldset>
    {:else}
      <label class="flex flex-col gap-1">
        <span>{field.label}</span>
        {#if field.help}<span class="text-text-muted">{field.help}</span>{/if}
        {#if field.type === 'toggle'}
          <input class="self-start" type="checkbox" onchange={(event) => (values[field.id] = event.currentTarget.checked)} />
        {:else if field.type === 'text'}
          <input
            class="rounded-control border border-border-subtle bg-surface-hover px-2 py-1"
            use:systemTextInput={{ title: field.label }}
            type={field.style === 'secret' ? 'password' : 'text'}
            value={values[field.id] ?? field.initial}
            autocomplete="off"
            oninput={(event) => (values[field.id] = event.currentTarget.value)}
          />
        {/if}
      </label>
    {/if}
  {/each}
</div>
<div class="flex flex-wrap items-center gap-1.5">
  {#if footerToggle}
    {@const toggle = footerToggle}
    <label class="mr-auto flex items-center gap-2">
      <input type="checkbox" disabled={pending} checked={values[toggle.id] === true}
        onchange={(event) => (values[toggle.id] = event.currentTarget.checked)} />
      {toggle.label}
    </label>
  {/if}
  {#if pages && pages.length > 1}
    <div class="mr-auto flex shrink-0 items-center gap-1">
      <button type="button" class="rounded-control px-2 py-1 disabled:opacity-50"
        disabled={pending || page === 0} aria-label={m.floating_chat_previous_question()}
        onclick={() => showPage(page - 1)}>←</button>
      <span class="text-text-secondary">{page + 1} / {pages.length}</span>
      <button type="button" class="rounded-control px-2 py-1 disabled:opacity-50"
        disabled={pending || page === pages.length - 1} aria-label={m.floating_chat_next_question()}
        onclick={() => showPage(page + 1)}>→</button>
    </div>
  {/if}
    {#each actions as action (action.id)}
    <button type="button" disabled={pending || (action.type === 'submit' && !form.canSubmit(submittedValues))} class="rounded-control px-2 py-1 disabled:opacity-50 {action.type === 'submit' ? 'bg-accent text-accent-contrast' : 'bg-surface-hover'}" onclick={() => respond(action.id)}>
      {action.label}
    </button>
  {/each}
</div>
{#if failed}<p role="alert" class="text-text-secondary">{m.agent_viewport_panel_failed()}</p>{/if}
