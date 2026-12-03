/** Text inserts that carry their text in `data`. Paste has its own handler; deletes have no text. */
const TEXT_INPUTS = new Set(["insertText", "insertReplacementText", "insertFromDrop"]);
export const MAX_TEXT = 2000;

/**
 * The text a `beforeinput` event types on the phone, or undefined. It covers text that comes with no
 * printable keydown: dictation, autofill, emoji pickers and automation (insertText). A printable keydown
 * calls preventDefault, so the browser sends no beforeinput for it and the text never goes twice.
 * During composition nothing goes: compositionend sends the whole word once.
 * Pure, so it is tested without a browser.
 */
export function textToSend({ inputType, data, isComposing }: { inputType: string; data: string | null; isComposing: boolean }) {
  if (isComposing || !data || !TEXT_INPUTS.has(inputType)) return undefined;
  return data.slice(0, MAX_TEXT);
}
