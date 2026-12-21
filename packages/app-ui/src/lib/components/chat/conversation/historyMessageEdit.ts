export type HistoryMessageEditMode =
  | { type: 'idle' }
  | {
      type: 'editing';
      threadId: string;
      beforeTurnId: string;
      originalContent: string;
      previousDraft: string;
    };

export type ComposerMethods = {
  getValue: () => string;
  setValue: (text: string, motion?: 'resize') => void;
};

export type EditingHistoryMessage = Extract<HistoryMessageEditMode, { type: 'editing' }>;

export function isCurrentHistoryMessageEdit(
  current: HistoryMessageEditMode,
  target: Pick<EditingHistoryMessage, 'threadId' | 'beforeTurnId'>,
) {
  return (
    current.type === 'editing' &&
    current.threadId === target.threadId &&
    current.beforeTurnId === target.beforeTurnId
  );
}

export function startHistoryMessageEdit(
  current: HistoryMessageEditMode,
  next: Omit<EditingHistoryMessage, 'type' | 'previousDraft'>,
  composerValue: string,
): EditingHistoryMessage {
  return {
    type: 'editing',
    ...next,
    previousDraft: current.type === 'editing' ? current.previousDraft : composerValue,
  };
}
