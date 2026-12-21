import type { MockAction } from './actions';
import {
  activeSession,
  type MockScenarioContext,
  type MockScenarioEntry,
} from './scenarios/scenarioContext';
import { messageScenarios } from './scenarios/messageScenarios';
import { toolScenarios } from './scenarios/toolScenarios';
import { androidToolScenarios } from './scenarios/androidToolScenarios';
import { turnActivityScenarios } from './turns/turnActivityScenarios';
import { interactionScenarios } from './interactions/interactionScenarios';
import { diagnosticScenarios } from './scenarios/diagnosticScenarios';
import { backgroundTerminalActivity } from './backgroundTerminals/backgroundTerminalActivity';
import { fullFlowScenario } from './turns/fullFlowScenario';

export { runFullFlowScenario } from './turns/fullFlowScenario';
export type { MockScenarioContext } from './scenarios/scenarioContext';

const scenarios = new Map<MockAction, MockScenarioEntry[1]>();
for (const group of [
  messageScenarios,
  toolScenarios,
  androidToolScenarios,
  turnActivityScenarios,
  interactionScenarios,
  diagnosticScenarios,
  backgroundTerminalActivity,
  fullFlowScenario,
]) {
  for (const [action, run] of group) {
    if (scenarios.has(action)) throw new Error('重复的 Mock 场景：' + action);
    scenarios.set(action, run);
  }
}

export function runMockAction(ctx: MockScenarioContext, action: MockAction, payload?: unknown) {
  const current = activeSession(ctx);
  if (!current) return;

  console.log('[MockControls] Triggering action: ' + action, payload);
  scenarios.get(action)?.(ctx, current, payload);
}
