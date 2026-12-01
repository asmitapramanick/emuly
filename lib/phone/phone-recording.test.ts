import test from "node:test";
import assert from "node:assert/strict";
import { createBrowserRecording } from "../../components/phone/phone-recording.ts";

// Real SPS/PPS from x264, Constrained Baseline 720x1280.
const hex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const annexB = (...units: Uint8Array[]) => Buffer.concat(units.flatMap(unit => [Buffer.from([0, 0, 0, 1]), Buffer.from(unit)]));
const videoConfig = annexB(hex("6742c01fd900b40a1b0110000003001000000303c0f1832480"), hex("68cb83cb20"));
const frame = (key: boolean) => annexB(Uint8Array.from({ length: 40 }, (_, i) => i ? (i % 7) + 1 : key ? 0x65 : 0x41));
// OpusHead: magic, version 1, 2 channels, pre-skip 312, 48000 Hz, gain 0, mapping family 0.
const opusHead = Uint8Array.from([...Buffer.from("OpusHead"), 1, 2, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0]);
const sound = (pts: number) => ({ audio: true, config: false, key: false, pts, data: new Uint8Array(120).fill(9) });

test("a recording that starts mid-stream keeps the phone's audio", async () => {
  // The stream joined earlier: the OpusHead went past before Record was clicked. After the click
  // the runner sends a new video config and keyframe (the keyframe request), but never a new OpusHead.
  let clock = 1_000;
  const recording = createBrowserRecording(() => clock, { audio: true, config: true, key: false, pts: 0, data: opusHead });
  recording.add({ config: true, key: false, pts: 5_000_000, data: videoConfig });
  recording.add({ config: false, key: true, pts: 5_000_000, data: frame(true) });
  for (let i = 1; i <= 10; i++) { clock += 20; recording.add(sound(5_000_000 + i * 20_000)); }
  clock += 20; recording.add({ config: false, key: false, pts: 5_220_000, data: frame(false) });

  const file = Buffer.from(await recording.finish()!.arrayBuffer()).toString("latin1");
  assert.ok(file.includes("soun"), "the MP4 has an audio track");
  assert.ok(file.includes("dOps"), "the audio track has its Opus config");
});
