import {
  ApprovalKind,
  type ApprovalPermissionGroup,
  describeApproval,
  describeFloatingApprovalSummary,
  elicitationNumericPresentation,
  elicitationOptions,
  encodeElicitation,
  encodeUserInput,
  isElicitationFormValid,
} from '@ririv/agent-ui';
import type { InteractionActionIcon } from '@ririv/icons';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import type { ConversationInteraction } from './conversationInteraction';
import { floatingInteractionLabel } from './conversationInteraction';

type Option = { value: string; label: string; description?: string };
type TextStyle = 'plain' | 'multiline' | 'secret';
type Field = { id: string; label: string; help?: string } & (
  | {
      type: 'text';
      initial: string;
      required?: 'nonempty' | 'nonblank';
    } & (
      | { style: TextStyle }
      | { style: 'number' | 'integer'; placeholder: string; invalidMessage: string }
    )
  | { type: 'choice' | 'multiple'; options: Option[]; required: boolean }
  | { type: 'toggle' }
);
type Action = {
  id: string;
  label: string;
  type: 'cancel' | 'submit' | 'utility';
  icon: InteractionActionIcon;
};
type QuestionPage = { fields: Field[] };
type FooterToggle = { id: string; label: string };
type FormBody =
  | { type: 'form'; fields: Field[]; footerToggle: FooterToggle | null }
  | { type: 'questionnaire'; pages: [QuestionPage, ...QuestionPage[]] };

const singleForm = (fields: Field[] = [], footerToggle: FooterToggle | null = null): FormBody =>
  ({ type: 'form', fields, footerToggle });
export const floatingInteractionFields = (body: FormBody): Field[] =>
  body.type === 'form' ? body.fields : body.pages.flatMap((page) => page.fields);

type Values = Record<string, unknown>;
type CommandPreview = { text: string; cwd: string | null };
type ReplyBridge = Pick<
  BridgeClient,
  | 'approveCommand'
  | 'denyCommand'
  | 'respondUserInput'
  | 'resolveElicitation'
  | 'openAuthorizationUrl'
>;

const cancel = (label = m.common_cancel()): Action => ({
  id: 'cancel',
  label,
  type: 'cancel',
  icon: 'close',
});
const submit = (label: string): Action => ({
  id: 'submit',
  label,
  type: 'submit',
  icon: 'check',
});
const text = (
  id: string,
  label: string,
  style: TextStyle,
  initial = '',
  required?: 'nonempty' | 'nonblank',
): Field => ({ type: 'text', id, label, style, initial, required });
const fieldText = (values: Values, id: string): string =>
  typeof values[id] === 'string' ? values[id] : '';
const reportReplyFailure = (error: unknown): never => {
  throw error;
};

export function createFloatingInteractionForm(
  bridge: ReplyBridge,
  threadId: string,
  request: ConversationInteraction,
  fileChanges: string[] = [],
) {
  const key = JSON.stringify([
    threadId,
    request.type,
    'requestId' in request.value ? request.value.requestId : request.value.id,
  ]);
  const label = floatingInteractionLabel(request);
  const form = (
    title: string,
    details: string[],
    body: FormBody,
    actions: Action[],
    reply: (action: string, values: Values) => void | Promise<unknown>,
    permissions: ApprovalPermissionGroup[] = [],
    command: CommandPreview | null = null,
  ) => ({
    presentation: {
      type: 'waiting' as const,
      key,
      label,
      title,
      details,
      body,
      actions,
      permissions,
      command,
    },
    canSubmit: (values: Values) =>
      request.type !== 'elicitation' || isElicitationFormValid(request.value, values),
    async respond(action: string, values: Values) {
      // 原生只发送界面操作；请求身份、当前可用按钮和表单值都在 Web 端复核。
      const selected = actions.find((entry) => entry.id === action);
      if (!selected) throw new Error('待办操作已失效');
      if (selected.type === 'submit') {
        for (const field of floatingInteractionFields(body)) {
          const value = values[field.id];
          if (
            field.type === 'text' &&
            field.required &&
            !(field.required === 'nonblank'
              ? fieldText(values, field.id).trim()
              : fieldText(values, field.id))
          )
            throw new Error('待办必填项为空');
          if (
            (field.type === 'choice' || field.type === 'multiple') &&
            value !== undefined &&
            value !== ''
          ) {
            const selected = field.type === 'choice' ? [value] : value;
            if (
              !Array.isArray(selected) ||
              selected.some((item) => !field.options.some((option) => option.value === item))
            )
              throw new Error('待办选项已失效');
          }
        }
      }
      await reply(action, values);
    },
  });

  switch (request.type) {
    case 'approval': {
      const approval = request.value;
      const { title, options, permissions } = describeApproval(approval);
      const patch = approval.kind === ApprovalKind.Patch;
      const commandText = approval.kind === ApprovalKind.Exec && approval.command.trim() ? approval.command : null;
      const reason = approval.reason?.trim() === commandText?.trim() ? null : approval.reason;
      const details = describeFloatingApprovalSummary({ ...approval, reason });
      const command: CommandPreview | null = commandText === null ? null : {
        text: commandText,
        cwd: approval.cwd?.trim() ? approval.cwd : null,
      };
      if (patch) details.push(...(fileChanges.length ? fileChanges : [m.approval_patch_waiting_files()]));
      return form(
        patch ? m.approval_file_change_request() : title,
        details,
        singleForm(),
        options.filter((option) => !patch || fileChanges.length > 0 || option.intent !== 'approve')
          .map((option): Action => ({
          id: option.id,
          label: option.code ? `${option.label} ${option.code}` : option.label,
          type: option.intent === 'approve' ? 'submit' : 'cancel',
          icon: option.icon,
        })),
        (action) => {
          if (!approval.options?.length && action === 'decline')
            bridge.denyCommand(threadId, approval.id, approval.kind);
          else bridge.approveCommand(threadId, approval.id, approval.kind, action);
        },
        permissions,
        command,
      );
    }
    case 'userInput': {
      const pending = request.value;
      const [first, ...remaining] = pending.questions.map((question, index): QuestionPage => {
        const name = question.header
          ? `${question.header} · ${question.question}`
          : question.question;
        const note = text(
          `note:${index}`,
          question.options?.length ? m.floating_chat_answer_note() : name,
          question.isSecret ? 'secret' : 'multiline',
        );
        const fields: Field[] = question.options?.length
          ? [
              {
                type: 'choice',
                id: `choice:${index}`,
                label: name,
                required: false,
                options: question.options.map((option) => ({
                  value: option.label,
                  label: option.label,
                  description: option.description,
                })),
              },
              note,
            ]
          : [note];
        return { fields };
      });
      return form(
        label,
        [],
        first ? { type: 'questionnaire', pages: [first, ...remaining] } : singleForm(),
        [cancel(), submit(m.floating_chat_submit_answer())],
        (action, values) => {
          const answers =
            action === 'cancel'
              ? {}
              : Object.fromEntries(
                  pending.questions.map((question, index) => {
                    const choice = fieldText(values, `choice:${index}`);
                    return [
                      question.id,
                      {
                        selected: choice ? [choice] : [],
                        other: fieldText(values, `note:${index}`),
                      },
                    ];
                  }),
                );
          bridge.respondUserInput(
            threadId,
            pending.id,
            encodeUserInput(pending, answers),
            action === 'cancel' ? 'cancelled' : 'answered',
          );
        },
      );
    }
    case 'phoneControl': {
      const { request: phone, decide } = request.value;
      const product = phone.type === 'shizuku' && phone.product === 'sui' ? 'Sui' : 'Shizuku';
      const root = phone.type === 'shizuku' && phone.identity === 'root';
      const detail =
        phone.type === 'adb'
          ? m.phone_control_approval_adb()
          : root
            ? m.phone_control_approval_shizuku_root({ product })
            : m.phone_control_approval_shizuku_shell({ product });
      return form(
        m.phone_control_approval_title(),
        [detail],
        singleForm(),
        [
          cancel(),
          submit(root ? m.android_backend_connect_root() : m.phone_control_approval_allow()),
        ],
        (action) => decide(action === 'cancel' ? 'decline' : 'accept', reportReplyFailure),
      );
    }
    case 'ssh': {
      const { request: ssh, decide } = request.value;
      const { displayName, host, port, authentication } = ssh.profile;
      const endpoint = `${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}:${port}`;
      const connectionLabel = displayName?.trim() || endpoint;
      const verification = ssh.verification;
      if (verification.type === 'hostKeyChanged') {
        return form(
          m.ssh_execution_approval_connect_title(),
          [
            connectionLabel,
            ...(connectionLabel === endpoint ? [] : [endpoint]),
            m.execution_provider_host_changed_description(),
            m.ssh_execution_approval_host_changed_resolution(),
            `${m.execution_provider_saved_fingerprint()}: ${verification.trusted.sha256Fingerprint}`,
            `${m.execution_provider_fingerprint()}: ${verification.observed.sha256Fingerprint}`,
          ],
          singleForm(),
          [cancel()],
          () => decide({ type: 'decline' }, reportReplyFailure),
        );
      }
      const details = verification.type === 'confirmFirstUse'
        ? [
            connectionLabel,
            connectionLabel === endpoint
              ? m.floating_chat_verify_first_ssh_fingerprint()
              : m.execution_provider_confirm_host_description({ host, port: String(port) }),
            verification.observed.sha256Fingerprint,
          ]
        : [connectionLabel];
      const password = authentication.type === 'password';
      const savedPassword = password && ssh.passwordStatus.type === 'saved';
      const passwordHelp = savedPassword
        ? m.execution_provider_password_saved_hint()
        : password && ssh.passwordStatus.type === 'unavailable'
          ? ssh.passwordStatus.message
          : undefined;
      const remember = password && (ssh.passwordStatus.type === 'notSaved' || ssh.passwordStatus.type === 'saved')
        ? { id: 'remember', label: m.floating_chat_remember_password() }
        : null;
      return form(
        m.ssh_execution_approval_connect_title(),
        details,
        singleForm([
          text(
            'username',
            m.execution_provider_username(),
            'plain',
            ssh.profile.username ?? '',
            'nonblank',
          ),
          {
            ...text(
              'secret',
              password ? m.execution_provider_password() : m.execution_provider_key_passphrase(),
              'secret',
              '',
              password && !savedPassword ? 'nonempty' : undefined,
            ),
            help: passwordHelp,
          },
        ], remember),
        [cancel(), submit(m.ssh_execution_approval_connect())],
        (action, values) => {
          if (action === 'cancel') return decide({ type: 'decline' }, reportReplyFailure);
          const secret = fieldText(values, 'secret');
          const username = fieldText(values, 'username').trim();
          if (password && !secret && (!savedPassword || username !== ssh.profile.username)) {
            throw new Error(m.execution_provider_password_required());
          }
          return decide(
            {
              type: 'connect',
              username,
              authentication: password
                ? secret
                  ? {
                      type: 'password',
                      password: secret,
                      ...(remember && values[remember.id] === true ? { remember: true } : {}),
                    }
                  : { type: 'savedPassword' }
                : {
                    type: 'privateKeyFile',
                    path: authentication.path,
                    passphrase: secret || undefined,
                  },
            },
            reportReplyFailure,
          );
        },
      );
    }
    case 'elicitation': {
      const pending = request.value;
      const details = [pending.serverName, pending.message];
      const url = pending.mode === 'url' ? pending.url : null;
      const actions = [cancel(m.common_decline()), submit(m.phone_control_approval_allow())];
      if (url) {
        actions.splice(0, 0, {
          id: 'openUrl',
          label: m.floating_chat_open_authorization(),
          type: 'utility',
          icon: 'external-link',
        });
        details.push(url);
      }
      const fields = pending.mode === 'url'
        ? []
        : Object.entries(pending.schema?.properties ?? {}).map(([id, raw]): Field => {
            const schema = raw as Record<string, unknown>;
            const required = pending.schema?.required?.includes(id) ?? false;
            const label = `${String(schema.title ?? id)}${required ? ' *' : ''}`;
            const help = typeof schema.description === 'string' ? schema.description : undefined;
            if (schema.type === 'boolean') return { type: 'toggle', id, label, help };
            if (schema.type === 'array')
              return {
                type: 'multiple',
                id,
                label,
                help,
                required,
                options: schema.items
                  ? elicitationOptions(schema.items as Record<string, unknown>)
                  : [],
              };
            if (schema.type === 'number' || schema.type === 'integer') {
              return {
                type: 'text',
                id,
                label,
                help,
                style: schema.type,
                initial: '',
                required: required ? 'nonblank' : undefined,
                ...elicitationNumericPresentation(schema.type),
              };
            }
            const options = elicitationOptions(schema);
            if (options.length) return { type: 'choice', id, label, help, options, required };
            return {
              ...text(
                id,
                label,
                schema.format === 'password' ? 'secret' : 'plain',
                schema.default === undefined ? '' : String(schema.default),
                required ? 'nonblank' : undefined,
              ),
              help,
            };
          });
      return form(label, details, singleForm(fields), actions, (action, values) => {
        if (action === 'openUrl' && url) return bridge.openAuthorizationUrl(url);
        if (action === 'cancel')
          return bridge.resolveElicitation(threadId, pending.requestId, 'decline');
        bridge.resolveElicitation(
          threadId,
          pending.requestId,
          'accept',
          encodeElicitation(pending, values),
          pending.meta ?? null,
        );
      });
    }
  }
}
