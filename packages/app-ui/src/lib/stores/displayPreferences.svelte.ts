import { CHAT_FONT_SIZE_STORAGE_KEY } from '../storageKeys';

export const CHAT_FONT_SIZE_MIN = 14;
export const CHAT_FONT_SIZE_MAX = 19;
export const CHAT_FONT_SIZE_DEFAULT = 16;

function clampChatFontSize(value: number) {
  return Math.min(CHAT_FONT_SIZE_MAX, Math.max(CHAT_FONT_SIZE_MIN, value));
}

function parseStoredChatFontSize(value: string | null) {
  if (value === 'small') return 15;
  if (value === 'medium') return CHAT_FONT_SIZE_DEFAULT;
  if (value === 'large') return 17;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? clampChatFontSize(parsed) : CHAT_FONT_SIZE_DEFAULT;
}

function readInitialChatFontSize(): number {
  if (typeof localStorage === 'undefined') {
    return CHAT_FONT_SIZE_DEFAULT;
  }

  return parseStoredChatFontSize(localStorage.getItem(CHAT_FONT_SIZE_STORAGE_KEY));
}

class DisplayPreferencesStore {
  chatFontSizePx = $state(readInitialChatFontSize());

  setChatFontSizePx(size: number) {
    const nextSize = clampChatFontSize(size);
    this.chatFontSizePx = nextSize;
    localStorage.setItem(CHAT_FONT_SIZE_STORAGE_KEY, String(nextSize));
  }

  get chatFontSizeStyle() {
    const lineHeight = 1.58 + (this.chatFontSizePx - CHAT_FONT_SIZE_MIN) * 0.02;
    return `--chat-markdown-font-size: ${this.chatFontSizePx}px; --chat-markdown-line-height: ${lineHeight.toFixed(2)};`;
  }

  get chatContentStyle() {
    const body = this.chatFontSizePx;
    const lineHeight = 1.58 + (body - CHAT_FONT_SIZE_MIN) * 0.02;
    return [
      `--chat-text-2xs: ${Math.max(9, body - 6)}px`,
      `--chat-text-11: ${Math.max(12, body - 3)}px`,
      `--chat-text-xs: ${Math.max(13, body - 3)}px`,
      `--chat-text-13: ${Math.max(14, body - 2)}px`,
      `--chat-text-sm: ${Math.max(14, body - 1)}px`,
      `--chat-text-base: ${body}px`,
      `--chat-text-lg: ${body + 2}px`,
      `--chat-text-line-height: ${lineHeight.toFixed(2)}`,
    ].join('; ');
  }
}

export const displayPreferences = new DisplayPreferencesStore();
