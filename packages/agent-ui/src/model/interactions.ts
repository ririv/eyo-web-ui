import type { JsonValue } from './json.js';
import type { CommandAction, UserInputQuestion } from './items.js';

/*
 * 等待用户处理的交互请求。界面只负责展示和收集用户决定，
 * 决定如何回传给后端由宿主的运行时负责。
 */

export const ApprovalKind = {
  Exec: 'exec',
  Patch: 'patch',
  Permissions: 'permissions',
} as const;
export type ApprovalKind = (typeof ApprovalKind)[keyof typeof ApprovalKind];

/** 请求报告的执行环境；缺少信息不等于本机。 */
export type ApprovalEnvironment =
  | { type: 'unreported' }
  | { type: 'identified'; environmentId: string };

export interface ApprovalOption {
  id: string;
  label: string;
  /** 跟在文案后的命令片段，以行内代码样式展示，不拼进 label。 */
  code?: string;
  intent: 'approve' | 'deny' | 'cancel';
}

export type ApprovalPermissionRule =
  | { type: 'network'; enabled: boolean }
  | { type: 'fileSystem'; access: 'read' | 'write' | 'deny'; target: string };

export interface PendingApproval {
  environment: ApprovalEnvironment;
  id: string;
  /** 所属轮次；文件修改审批用它与文件变更条目配对。 */
  turnId?: string;
  command: string;
  displayCommand?: string;
  kind: ApprovalKind;
  reason?: string | null;
  cwd?: string | null;
  title?: string;
  networkHost?: string | null;
  commandActions?: CommandAction[];
  grantRoot?: string | null;
  permissionRules?: ApprovalPermissionRule[];
  options?: ApprovalOption[];
}

export interface PendingUserInput {
  id: string;
  questions: UserInputQuestion[];
}

/** 每个问题的回答草稿：选中的选项与补充文字。 */
export type UserInputAnswers = Record<string, { selected: string[]; other: string }>;

export type ElicitationMode = 'form' | 'openai/form' | 'url';

export type ElicitationSchema = {
  type: string;
  properties: Record<string, JsonValue | undefined>;
  required?: string[];
};

/** 请求方附带的元数据，界面原样回传，不解释其内容。 */
export type ElicitationMetadata = JsonValue | null;

export type ElicitationContent = JsonValue | null;

export interface PendingElicitation {
  serverName: string;
  requestId: string;
  message: string;
  mode?: ElicitationMode;
  schema?: ElicitationSchema;
  url?: string;
  meta?: ElicitationMetadata;
}

export type PendingInteraction =
  | { type: 'approval'; value: PendingApproval }
  | { type: 'userInput'; value: PendingUserInput }
  | { type: 'elicitation'; value: PendingElicitation };
