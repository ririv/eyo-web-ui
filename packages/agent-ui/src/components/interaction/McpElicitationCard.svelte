<script lang="ts">
  import { MessageCircleQuestionMark } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import { StyledSelect, Switch } from '@ririv/shared-kit-svelte';
  import RequestCard from './RequestCard.svelte';
  import RequestCardButton from './RequestCardButton.svelte';
  import RequestChoice from './RequestChoice.svelte';
  import {
    REQUEST_SINGLE_LINE_FIELD_CLASS,
    REQUEST_HINT_CLASS,
    REQUEST_LABEL_CLASS,
  } from './requestCardStyles.js';
  import type { PendingElicitation, ElicitationContent } from '../../model/index.js';
  import {
    elicitationNumericPresentation,
    elicitationOptions,
    encodeElicitation,
    isElicitationFormValid,
    parseElicitationNumber,
  } from '../../presentation/interactionForms.js';
  import * as m from '../../paraglide/messages.js';

  let {
    pending,
    remainingRequests = 0,
    viewportHeight,
    feedback,
    onCancel,
    onSubmit,
    onOpenAuthorizationUrl,
  }: {
    pending: PendingElicitation;
    remainingRequests?: number;
    viewportHeight: number;
    feedback?: Snippet;
    onCancel: () => void;
    onSubmit: (content: ElicitationContent) => void;
    /** 授权链接交给宿主打开，通常是平台内的授权浏览器。 */
    onOpenAuthorizationUrl: (url: string) => void;
  } = $props();

  let values = $state<Record<string, string | boolean | string[] | null>>({});
  const formId = $props.id();

  let fields = $derived(Object.entries(pending.schema?.properties ?? {}));
  let required = $derived(new Set(pending.schema?.required ?? []));
  let canSubmit = $derived(isElicitationFormValid(pending, values));

  function fieldTitle(name: string, schema: Record<string, unknown>) {
    return String(schema.title ?? name);
  }

  function schemaRecord(schema: unknown) {
    return schema as Record<string, unknown>;
  }

  function stringValue(name: string, initial = '') {
    const value = values[name];
    return typeof value === 'string' ? value : initial;
  }

  function fieldDescription(schema: Record<string, unknown>) {
    return typeof schema.description === 'string' ? schema.description : null;
  }

  function updateMultiValue(name: string, option: string, checked: boolean) {
    const current = Array.isArray(values[name]) ? (values[name] as string[]) : [];
    values[name] = checked ? [...current, option] : current.filter((value) => value !== option);
  }

  function submit() {
    if (canSubmit) onSubmit(encodeElicitation(pending, values));
  }

  function openAuthorizationLink(event: MouseEvent, url: string) {
    event.preventDefault();
    onOpenAuthorizationUrl(url);
  }
</script>

<RequestCard
  title={m.chat_mcp_elicitation_title()}
  icon={MessageCircleQuestionMark}
  {remainingRequests}
  {viewportHeight}
  {feedback}
>
  <div class="flex flex-col gap-3">
    <div>
      <div class={REQUEST_HINT_CLASS}>{pending.serverName}</div>
      <p class="mt-0.5 text-[14px] leading-relaxed text-text-primary">{pending.message}</p>
    </div>

    {#if pending.mode === 'url' && pending.url}
      <a
        class="self-start rounded-md text-[13px] font-medium text-accent underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
        href={pending.url}
        onclick={(event) => openAuthorizationLink(event, pending.url!)}
      >
        {m.chat_mcp_elicitation_open_link()}
      </a>
    {:else if fields.length > 0}
      <div class="flex flex-col gap-3">
        {#each fields as [name, schemaValue] (name)}
          {@const schema = schemaRecord(schemaValue)}
          {@const options = elicitationOptions(schema)}
          {@const label = `${fieldTitle(name, schema)}${required.has(name) ? ' *' : ''}`}
          {@const description = fieldDescription(schema)}
          {#if schema.type === 'boolean'}
            <div class="flex items-center gap-3">
              <div class="min-w-0 flex-1">
                <div class={REQUEST_LABEL_CLASS}>{label}</div>
                {#if description}<div class={REQUEST_HINT_CLASS}>{description}</div>{/if}
              </div>
              <Switch
                checked={Boolean(values[name])}
                {label}
                onChange={(checked: boolean) => (values[name] = checked)}
              />
            </div>
          {:else if schema.type === 'array'}
            <fieldset class="flex flex-col gap-1.5">
              <legend class="mb-1.5 {REQUEST_LABEL_CLASS}">{label}</legend>
              {#if description}<div class={REQUEST_HINT_CLASS}>{description}</div>{/if}
              {#each schema.items ? elicitationOptions(schemaRecord(schema.items)) : [] as option (option.value)}
                <RequestChoice
                  type="checkbox"
                  {name}
                  label={option.label}
                  checked={Array.isArray(values[name]) &&
                    (values[name] as string[]).includes(option.value)}
                  onchange={(checked) => updateMultiValue(name, option.value, checked)}
                />
              {/each}
            </fieldset>
          {:else if options.length > 0 && schema.type !== 'number' && schema.type !== 'integer'}
            {@const id = `${formId}-${encodeURIComponent(name)}`}
            {@const placeholder = m.chat_mcp_elicitation_select_placeholder()}
            {@const selected = values[name]}
            <div class="flex flex-col gap-1.5">
              <label for={id} class={REQUEST_LABEL_CLASS}>{label}</label>
              {#if description}
                <span id={`${id}-description`} class={REQUEST_HINT_CLASS}>{description}</span>
              {/if}
              <StyledSelect
                {id}
                {placeholder}
                triggerClass={REQUEST_SINGLE_LINE_FIELD_CLASS}
                ariaDescribedby={description ? `${id}-description` : undefined}
                value={typeof selected === 'string' ? selected : undefined}
                options={[
                  ...(required.has(name) ? [] : [{ id: '', label: m.chat_mcp_elicitation_select_none() }]),
                  ...options.filter((option) => option.value !== '')
                    .map((option) => ({ id: option.value, label: option.label })),
                ]}
                onSelect={(value: string) => (values[name] = value)}
              />
            </div>
          {:else if schema.type === 'number' || schema.type === 'integer'}
            {@const id = `${formId}-${encodeURIComponent(name)}`}
            {@const numeric = elicitationNumericPresentation(schema.type)}
            {@const input = values[name]}
            {@const invalid = input === null ||
              (typeof input === 'string' && input !== '' && parseElicitationNumber(input, schema.type) === null)}
            <div class="flex flex-col gap-1.5">
              <div class="flex items-baseline justify-between gap-2">
                <label for={id} class="min-w-0 {REQUEST_LABEL_CLASS}">{label}</label>
                {#if invalid}
                  <span id={`${id}-error`} class="shrink-0 text-xs text-danger">{numeric.invalidMessage}</span>
                {/if}
              </div>
              {#if description}
                <span id={`${id}-description`} class={REQUEST_HINT_CLASS}>{description}</span>
              {/if}
              <input
                {id}
                type="number"
                step={schema.type === 'integer' ? 1 : 'any'}
                placeholder={numeric.placeholder}
                aria-invalid={invalid}
                aria-describedby={[
                  description ? `${id}-description` : null,
                  invalid ? `${id}-error` : null,
                ].filter(Boolean).join(' ') || undefined}
                required={required.has(name)}
                oninput={({ currentTarget }) => {
                  // 浏览器用空字符串表示未录完的数字，不能把它当成用户清空字段。
                  values[name] = currentTarget.validity.badInput ? null : currentTarget.value;
                }}
                class={REQUEST_SINGLE_LINE_FIELD_CLASS}
              />
            </div>
          {:else}
            <label class="flex flex-col gap-1.5">
              <span class={REQUEST_LABEL_CLASS}>{label}</span>
              {#if description}<span class={REQUEST_HINT_CLASS}>{description}</span>{/if}
              <input
                type={schema.format === 'password' ? 'password' : 'text'}
                required={required.has(name)}
                value={stringValue(name, schema.default === undefined ? '' : String(schema.default))}
                oninput={(event) => (values[name] = event.currentTarget.value)}
                class={REQUEST_SINGLE_LINE_FIELD_CLASS}
              />
            </label>
          {/if}
        {/each}
      </div>
    {/if}
  </div>

  {#snippet actions()}
    <RequestCardButton variant="quiet" icon="close" onclick={onCancel}>
      {m.common_decline()}
    </RequestCardButton>
    <RequestCardButton variant="primary" icon="check" disabled={!canSubmit} onclick={submit}>
      {m.common_allow()}
    </RequestCardButton>
  {/snippet}
</RequestCard>
