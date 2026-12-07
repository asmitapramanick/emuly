import { test } from "node:test";
import assert from "node:assert/strict";
import { notesVtt, spokenSrt } from "./recording-notes.ts";

test("notes become WebVTT cues that last until the next note", () => {
  assert.equal(notesVtt([]), "WEBVTT\n");
  assert.equal(notesVtt([{ t_s: 0, text: "Open the app" }, { t_s: 2.25, text: "Tap -->\n\nSubmit" },
    { t_s: 3661.5, text: "Done" }], 3_670_000),
    "WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.250\nOpen the app\n\n2\n00:00:02.250 --> 01:01:01.500\nTap ->\nSubmit\n\n3\n01:01:01.500 --> 01:01:04.500\nDone\n");
});

test("spoken lines become SRT cues: until the next line, about the time to say it, and not past the video end", () => {
  assert.equal(spokenSrt([]), "");
  assert.equal(spokenSrt([{ t_s: 0.5, text: "Sign in. Button" }, { t_s: 1.2, text: "Email,\nedit box" },
    { t_s: 61, text: "x".repeat(200) }], 62_000),
    "1\n00:00:00,500 --> 00:00:01,200\nSign in. Button\n\n2\n00:00:01,200 --> 00:00:03,100\nEmail, edit box\n\n3\n00:01:01,000 --> 00:01:02,000\n" + "x".repeat(200) + "\n");
});

test("SRT skips blank lines and lines spoken after the video end, and numbers the rest", () => {
  assert.equal(spokenSrt([{ t_s: 1, text: "  \n " }, { t_s: 2, text: "OK" }, { t_s: 9, text: "late" }], 5_000),
    "1\n00:00:02,000 --> 00:00:03,120\nOK\n");
});
