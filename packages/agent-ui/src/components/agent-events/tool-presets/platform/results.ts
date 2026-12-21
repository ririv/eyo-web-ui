import { ExecStatus, type ClientToolCall } from '../../../../model/index.js';
import * as m from '../../../../paraglide/messages.js';
import {
  dimensions, displayText, fieldRows, object, parseToolJson, platformToolArguments,
  type Json, type JsonObject, type PlatformToolField,
} from './fields.js';

export type PlatformDetailSection =
  | { type: 'text'; label: string; text: string }
  | { type: 'list'; label: string; entries: Array<{ text: string; note?: string }>; truncated: boolean };

type ResultView = {
  rows?: ReturnType<typeof fieldRows>;
  sections?: PlatformDetailSection[];
};
type FormatResult = (result: JsonObject | null, output: string | null, status: ExecStatus) => ResultView;
export type DetailPreset =
  | { type: 'hidden' }
  | { type: 'summary'; fields: readonly PlatformToolField[]; format: FormatResult };

export const hideDetails: DetailPreset = { type: 'hidden' };
export function summarize(fields: readonly PlatformToolField[], format: FormatResult = () => ({})): DetailPreset {
  return { type: 'summary', fields, format };
}

export function platformDetails(data: ClientToolCall, preset: DetailPreset) {
  if (preset.type === 'hidden') return { rows: [], sections: [] };
  const result = object(parseToolJson(data.output));
  const { rows = [], sections = [] } = preset.format(result, data.output, data.status);
  return {
    rows: [...fieldRows(platformToolArguments(data), result, preset.fields), ...rows],
    sections,
  };
}

const statusLabels = {
  [ExecStatus.Running]: m.msg_agent_status_running,
  [ExecStatus.Success]: m.msg_agent_status_completed,
  [ExecStatus.Failed]: m.msg_agent_status_errored,
};
export const executionStatus: FormatResult = (_, __, status) => ({
  rows: [{ label: m.msg_platform_tool_status(), value: statusLabels[status]() }],
});

function textResult(label: string, value: string | null): ResultView {
  return value ? { sections: [{ type: 'text', label, text: value }] } : {};
}

type ListEntry = Extract<PlatformDetailSection, { type: 'list' }>['entries'][number];
function listResult(
  value: Json | undefined, countLabel: string, label: string,
  entry: (item: JsonObject) => ListEntry | null,
  sourceTruncated = false,
): ResultView {
  if (!Array.isArray(value)) return {};
  const entries = value.flatMap((item) => {
    const record = object(item);
    const view = record && entry(record);
    return view ? [view] : [];
  });
  const limit = 24;
  const sections: PlatformDetailSection[] = entries.length || sourceTruncated
    ? [{ type: 'list', label, entries: entries.slice(0, limit), truncated: sourceTruncated || entries.length > limit }]
    : [];
  return { rows: [{ label: countLabel, value: value.length }], sections };
}

export const screenControls: FormatResult = (result) => listResult(
  result?.nodes, m.msg_platform_tool_node_count(), m.msg_platform_tool_controls_list(),
  (node) => {
    const text = displayText(node.text) ?? displayText(node.description);
    return text ? { text } : null;
  },
  result?.truncated === true,
);

export const pageStructure: FormatResult = (result) =>
  textResult(m.msg_platform_tool_page_structure(), displayText(result?.snapshot));

export const browserWindows: FormatResult = (result) => {
  const data = object(object(object(result?.event)?.payload)?.data);
  const observation = data?.op === 'native_windows' ? object(data.nativeWindows) : null;
  if (observation?.status === 'unsupported') {
    return textResult(m.msg_platform_tool_status(), displayText(observation.reason));
  }
  return listResult(
    observation?.windows, m.msg_platform_tool_window_count(), m.msg_platform_tool_window_list(),
    (window) => {
      const text = Array.isArray(window.text) ? window.text.map(displayText).filter(Boolean).join(' · ') : '';
      return text ? { text } : null;
    },
  );
};

export const waylandWindows: FormatResult = (_, output) => {
  // 原生端把窗口数组和远端状态分别放在同一条工具文本的两个段落中。
  const encoded = output?.match(/^当前图形窗口：(\[[\s\S]*?\])(?:；远端图形会话：[\s\S]*)?$/)?.[1];
  return listResult(
    parseToolJson(encoded ?? null), m.msg_platform_tool_window_count(), m.msg_platform_tool_window_list(),
    (window) => {
      const text = displayText(window.title);
      return text ? { text, note: window.focused === true ? m.msg_platform_tool_foreground() : undefined } : null;
    },
  );
};

export const browserDebug: FormatResult = (result) => {
  const size = dimensions(object(object(result?.result)?.cssContentSize));
  return size ? { rows: [{ label: m.msg_platform_tool_page_dimensions(), value: size }] } : {};
};

function nativeText(output: string | null): string | null {
  const value = output?.trim();
  if (!value) return null;
  const structured = value.startsWith('{') || value.startsWith('[');
  return structured && parseToolJson(value) !== null ? null : value;
}

export const godotLog: FormatResult = (_, output, status) =>
  textResult(status === ExecStatus.Failed ? m.msg_mcp_error() : m.msg_platform_tool_run_log(), nativeText(output));

export const godotExportResult: FormatResult = (result, output, status) => {
  if (status === ExecStatus.Failed) return textResult(m.msg_mcp_error(), nativeText(output));
  const path = displayText(result?.output);
  return path ? { rows: [{ label: m.msg_platform_tool_output_path(), value: path }] } : {};
};
