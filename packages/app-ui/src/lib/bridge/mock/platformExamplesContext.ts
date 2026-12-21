import type { ChatRenderItem } from '@ririv/agent-ui';

export const MOCK_PLATFORM_EXAMPLES = Symbol('mock-platform-examples');

export type MockPlatformExamples = (items: ChatRenderItem[], platform: string) => ChatRenderItem[];
