import type { ClientToolCall } from '../../../../model/index.js';
import * as m from '../../../../paraglide/messages.js';

export type Json = Extract<ClientToolCall['presentation'], { type: 'generic' }>['arguments'];
export type JsonObject = { [key: string]: Json | undefined };
type FieldValue = string | number | null;

export type PlatformToolField = {
  label: () => string;
  value: (args: JsonObject | null, result: JsonObject | null) => FieldValue;
};

export function object(value: Json | undefined): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

export function displayText(value: Json | undefined): string | null {
  return typeof value === 'string' ? value.trim() || null : null;
}

function scalar(value: Json | undefined): FieldValue {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

export function parseToolJson(output: string | null): Json {
  if (!output || output.length > 262_144) return null;
  try {
    return JSON.parse(output) as Json;
  } catch {
    return null;
  }
}

export function platformToolArguments(data: ClientToolCall): JsonObject | null {
  return object(data.presentation.arguments);
}

export function fieldRows(
  args: JsonObject | null, result: JsonObject | null, fields: readonly PlatformToolField[],
) {
  return fields.flatMap((field) => {
    const value = field.value(args, result);
    return value === null ? [] : [{ label: field.label(), value }];
  });
}

export const inputField = (key: string, label: () => string): PlatformToolField => ({
  label, value: (args) => scalar(args?.[key]),
});
export function dimensions(value: JsonObject | null): string | null {
  const width = value?.width;
  const height = value?.height;
  return typeof width === 'number' && Number.isFinite(width)
    && typeof height === 'number' && Number.isFinite(height) ? `${width} × ${height}` : null;
}
export const dimensionsField: PlatformToolField = {
  label: m.msg_platform_tool_dimensions,
  value: (_, result) => dimensions(result),
};
