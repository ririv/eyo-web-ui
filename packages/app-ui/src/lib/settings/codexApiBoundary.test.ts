import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const settingsDirectory = dirname(fileURLToPath(import.meta.url));
const adaptedUiFiles = [
  join(settingsDirectory, '../components/chat/ChatArea.svelte'),
  join(settingsDirectory, '../components/chat/input/InputArea.svelte'),
  join(settingsDirectory, '../components/chat/interaction/InteractionArea.svelte'),
  join(settingsDirectory, '../components/chat/conversation/conversationSubmission.svelte.ts'),
  join(settingsDirectory, '../components/chat/input/model/ModelSelector.svelte'),
  join(settingsDirectory, '../components/chat/input/model/ReasoningEffortIcon.svelte'),
  join(settingsDirectory, '../components/chat/input/context/ContextUsageIndicator.svelte'),
  join(settingsDirectory, '../components/chat/input/model/reasoningEffort.ts'),
  join(settingsDirectory, '../../views/settings/codex/AccountPanel.svelte'),
  join(settingsDirectory, '../../views/settings/codex/AuthorizationCard.svelte'),
  join(settingsDirectory, '../stores/settings.svelte.ts'),
  join(settingsDirectory, 'modelCatalog.ts'),
];

describe('Codex API 界面边界', () => {
  it('已适配界面不直接依赖传输协议', async () => {
    const directImports: string[] = [];

    for (const file of adaptedUiFiles) {
      const source = await readFile(file, 'utf8');
      if (/from\s+['"]@ririv\/codex-api(?:['"/])/.test(source)) directImports.push(file);
    }

    expect(directImports).toEqual([]);
  });
});
