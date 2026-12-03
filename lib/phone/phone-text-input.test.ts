import { test } from "node:test";
import assert from "node:assert/strict";
import { textToSend } from "../../components/phone/phone-text-input.ts";

test("text inserted without a key event goes to the phone; composition and deletes do not", () => {
  assert.equal(textToSend({ inputType: "insertText", data: "emuly", isComposing: false }), "emuly");
  assert.equal(textToSend({ inputType: "insertReplacementText", data: "fixed", isComposing: false }), "fixed");
  assert.equal(textToSend({ inputType: "insertFromDrop", data: "dropped", isComposing: false }), "dropped");
  assert.equal(textToSend({ inputType: "insertText", data: "x".repeat(2500), isComposing: false })?.length, 2000);
  // compositionend sends the whole word once.
  assert.equal(textToSend({ inputType: "insertCompositionText", data: "日本", isComposing: true }), undefined);
  assert.equal(textToSend({ inputType: "insertText", data: "a", isComposing: true }), undefined);
  assert.equal(textToSend({ inputType: "deleteContentBackward", data: null, isComposing: false }), undefined);
  assert.equal(textToSend({ inputType: "insertText", data: "", isComposing: false }), undefined);
  // Paste has its own handler with the clipboard text.
  assert.equal(textToSend({ inputType: "insertFromPaste", data: null, isComposing: false }), undefined);
});
