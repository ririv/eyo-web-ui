import { ChatRenderItemType, type ChatRenderItem } from '../../model/index.js';
import {
  agentTurnFooterFromItems,
  type AgentTurnFooterData,
} from '../agent-turn-footer/agentTurnFooter.js';

export type ChatRenderEntry = Readonly<{
  item: ChatRenderItem;
}>;

type UserMessageRenderItem = Extract<
  ChatRenderItem,
  { type: typeof ChatRenderItemType.UserMessage }
>;

type UserMessageEntry = ChatRenderEntry & {
  item: UserMessageRenderItem;
};

export type UserTurn = Readonly<{
  entry: UserMessageEntry;
}>;

type TurnOrigin =
  | Readonly<{ type: 'user'; turn: UserTurn }>
  | Readonly<{
      type: 'conversation';
      item: Extract<
        ChatRenderItem,
        { type: typeof ChatRenderItemType.IncomingConversationQuestion | typeof ChatRenderItemType.ParentAgentTask }
      >;
    }>
  | Readonly<{ type: 'withoutPrompt' }>;

export type AgentTurn = Readonly<{
  entries: ChatRenderEntry[];
  footer: AgentTurnFooterData | null;
}>;

type AgentTurnProcess =
  | Readonly<{ type: 'inline'; entries: ChatRenderEntry[] }>
  | Readonly<{ type: 'collapsible'; entries: [ChatRenderEntry, ...ChatRenderEntry[]] }>;

export type AgentTurnContentLayout =
  | Readonly<{ type: 'processOnly'; process: Extract<AgentTurnProcess, { type: 'inline' }> }>
  | Readonly<{ type: 'withFinal'; process: AgentTurnProcess; finalEntry: ChatRenderEntry }>;

export type StandaloneFlowSection = Readonly<{
  type: 'standalone';
  key: string;
  entry: ChatRenderEntry;
}>;

export type ConversationTurn = Readonly<{
  type: 'turn';
  key: string;
  ordinal: number;
  origin: TurnOrigin;
  agentTurn: AgentTurn;
}>;

export type ConversationFlowSection = StandaloneFlowSection | ConversationTurn;

export type RunningFooterPlacement =
  | { type: 'hidden' }
  | { type: 'turn'; key: string }
  | { type: 'borrowed'; key: string }
  | { type: 'empty' };

export function runningFooterPlacement(
  sections: ConversationFlowSection[],
  activeKey: string | null,
): RunningFooterPlacement {
  if (activeKey === null) return { type: 'hidden' };
  if (sections.some((section) => section.type === 'turn' && section.key === activeKey)) {
    return { type: 'turn', key: activeKey };
  }
  // 「继续」开的是新轮次。没产生条目之前只借用列表末尾已有的操作槽，不改变旧轮次。
  const tail = sections.at(-1);
  if (tail?.type === 'turn' && tail.agentTurn.footer !== null) {
    return { type: 'borrowed', key: tail.key };
  }
  return { type: 'empty' };
}

function turnOrigin(item: ChatRenderItem): TurnOrigin {
  if (item.type === ChatRenderItemType.UserMessage) return { type: 'user', turn: { entry: { item } } };
  if (item.type === ChatRenderItemType.IncomingConversationQuestion || item.type === ChatRenderItemType.ParentAgentTask) {
    return { type: 'conversation', item };
  }
  return { type: 'withoutPrompt' };
}

type SectionSpan = { start: number; length: number; section: ConversationFlowSection };
type FlowProjection = {
  items: ChatRenderItem[];
  sections: ConversationFlowSection[];
  // 用每段首条消息的引用定位上一版的区间。分页或插入分割线会改变数组下标，
  // 但不一定改变该段内容；用旧下标找候选会错过这些仍可复用的段。
  spans: Map<ChatRenderItem, SectionSpan>;
};

function matchesSpan(items: ChatRenderItem[], start: number, prior: FlowProjection, span: SectionSpan) {
  // 流式增量会替换变化条目的对象，但沿用条目 ID 和轮次 ID；仅比较 ID 会漏掉更新。
  for (let offset = 0; offset < span.length; offset++) {
    if (items[start + offset] !== prior.items[span.start + offset]) return false;
  }
  return true;
}

/** 协议轮次决定分组，不能用用户气泡反推轮次边界。 */
function projectConversationFlow(items: ChatRenderItem[], prior?: FlowProjection): FlowProjection {
  if (prior?.items === items) return prior;
  const sections: ConversationFlowSection[] = [];
  const spans = new Map<ChatRenderItem, SectionSpan>();
  let ordinal = 0;
  let sameSections = Boolean(prior);

  for (let start = 0; start < items.length;) {
    const item = items[start];
    const turnId = item.turnId;
    const span = prior?.spans.get(item);
    let end = start + 1;
    let section: ConversationFlowSection;

    if (turnId === undefined) {
      section = span?.section ?? { type: 'standalone', key: `standalone:${item.type}:${item.data.id}`, entry: { item } };
    } else {
      ordinal++;
      // 复用要求：轮次序号未变、旧区间的每个条目引用未变，且本轮没有在旧区间之后继续延长。
      // 翻页可能改变序号；追加同轮工具或消息则会改变边界，即使旧条目引用全都没变。
      if (prior && span?.section.type === 'turn' && span.section.ordinal === ordinal &&
        items[start + span.length]?.turnId !== turnId && matchesSpan(items, start, prior, span)) {
        end = start + span.length;
        section = span.section;
      } else {
        while (end < items.length && items[end].turnId === turnId) end++;
        const origin = turnOrigin(item);
        const agentItems = items.slice(origin.type === 'withoutPrompt' ? start : start + 1, end);
        section = {
          type: 'turn', key: `turn:${turnId}`, ordinal, origin,
          agentTurn: {
            entries: agentItems.map((item) => ({ item })),
            footer: agentTurnFooterFromItems(agentItems),
          },
        };
      }
    }
    sameSections &&= section === prior?.sections[sections.length];
    sections.push(section);
    spans.set(item, { start, length: end - start, section });
    start = end;
  }

  // 分组顺序和内容都没变时，保留列表引用，避免下游收到无效更新。
  return { items, sections: sameSections && prior?.sections.length === sections.length ? prior.sections : sections, spans };
}

export function conversationFlowSections(items: ChatRenderItem[]): ConversationFlowSection[] {
  return projectConversationFlow(items).sections;
}

/** 先比对原始条目引用，未变化的轮次不用再次创建正文、复制文本和产物列表。 */
export function createConversationFlowSections() {
  let previous: FlowProjection | undefined;

  return (items: ChatRenderItem[]): ConversationFlowSection[] => {
    previous = projectConversationFlow(items, previous);
    return previous.sections;
  };
}

export function lastConversationTurn(sections: ConversationFlowSection[]): ConversationTurn | null {
  for (let index = sections.length - 1; index >= 0; index -= 1) {
    const section = sections[index];
    if (section?.type === 'turn') return section;
  }
  return null;
}

export function lastConversationTurnKey(sections: ConversationFlowSection[]): string | null {
  return lastConversationTurn(sections)?.key ?? null;
}

/**
 * 最终回复之外的轮内条目按原顺序组成同一个工作过程，工具结果随调用归组。
 * 运行中保持过程可见；已完成且有最终回复时，整个过程可折叠。
 */
export function agentTurnContentLayout(
  entries: ChatRenderEntry[],
  completed: boolean,
): AgentTurnContentLayout {
  if (entries.some(({ item }) => item.type === ChatRenderItemType.TurnFailure)) {
    return { type: 'processOnly', process: { type: 'inline', entries } };
  }
  // 插队之前的回复是已经发生的内容，不能在重新分组时挪到用户消息之后。
  const lastUserIndex = entries.findLastIndex(({ item }) => item.type === ChatRenderItemType.UserMessage);
  let finalIndex = entries.findLastIndex(({ item }, index) =>
    index > lastUserIndex && item.type === ChatRenderItemType.ProposedPlan);
  if (finalIndex < 0) {
    finalIndex = entries.findIndex(({ item }, index) =>
      index > lastUserIndex && item.type === ChatRenderItemType.AgentMessage && item.data.phase === 'final_answer');
  }

  if (finalIndex < 0 && completed) {
    for (let index = entries.length - 1; index > lastUserIndex; index -= 1) {
      const item = entries[index]?.item;
      if (item?.type === ChatRenderItemType.AgentMessage && item.data.phase !== 'commentary') {
        finalIndex = index;
        break;
      }
    }
  }

  const finalEntry = entries[finalIndex];
  if (!finalEntry) return { type: 'processOnly', process: { type: 'inline', entries } };

  const processEntries = entries.filter((_, index) => index !== finalIndex);
  const [first, ...rest] = processEntries;
  // 运行中补发的用户消息属于原轮次，但不能随工作过程一起隐藏。
  const includesUserInput = processEntries.some(({ item }) =>
    item.type === ChatRenderItemType.UserMessage || item.type === ChatRenderItemType.ParentAgentTask);
  return {
    type: 'withFinal',
    process: completed && first && !includesUserInput
      ? { type: 'collapsible', entries: [first, ...rest] }
      : { type: 'inline', entries: processEntries },
    finalEntry,
  };
}
