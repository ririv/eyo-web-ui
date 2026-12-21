import * as Lexical from 'lexical';
import { editingFormula } from './composerMath';

/** Read the text and caret with the same paragraph separator semantics. */
export function $mathSelection(selection: Lexical.RangeSelection) {
  const root = Lexical.$getRoot();
  const range = selection.clone();
  range.anchor.set(root.getKey(), 0, 'element');
  const caret = range.getTextContent().length;
  range.focus.set(root.getKey(), root.getChildrenSize(), 'element');
  return { text: range.getTextContent(), caret };
}

export function $editingFormula() {
  const selection = Lexical.$getSelection();
  if (!Lexical.$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  if (!Lexical.$getRoot().getTextContent().includes('$')) return null;
  const { text, caret } = $mathSelection(selection);
  return editingFormula(text, caret);
}
