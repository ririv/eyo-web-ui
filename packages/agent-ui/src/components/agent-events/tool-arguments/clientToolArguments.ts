import type { ClientToolCall } from '../../../model/index.js';
import { toolArguments } from './arguments.js';

export function clientToolArguments(data: ClientToolCall) {
  return toolArguments(data.presentation.arguments, {
    result: data.rawOutput ? { type: 'json', value: data.rawOutput } : null,
  });
}
