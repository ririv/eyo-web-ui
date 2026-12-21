import type { RequestUserInputItem } from '../model/index.js';

export type UserInputAnswerRow = {
  id: string;
  question: string;
  answer: { type: 'text'; values: string[] } | { type: 'secret' };
};

export function userInputAnswerRows(item: RequestUserInputItem): UserInputAnswerRow[] {
  if (item.state.type !== 'answered') return [];
  const { answers } = item.state;
  return item.questions.flatMap<UserInputAnswerRow>((question) => {
    const values = (answers[question.id] ?? [])
      .map((value) => value.replace(/^user_note:\s*/, '').trim())
      .filter(Boolean);
    if (values.length === 0) return [];
    return [
      {
        id: question.id,
        question: question.question,
        answer: question.isSecret ? { type: 'secret' } : { type: 'text', values },
      },
    ];
  });
}
