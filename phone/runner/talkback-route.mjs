// POST /talkback: state around talkback.mjs (screen size, console link, log reader, one action at a time).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { EMULATOR_SERIAL } from "./contracts.mjs";
import { ACTIONS, TALKBACK_PACKAGE, createConsole, gesture, onScript, play, spokenText } from "./talkback.mjs";
import { HttpError } from "./routes.mjs";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SPEECH_WAIT_MS = 1500;
/** After the first spoken line, wait this long for more lines of the same step. */
const SPEECH_TAIL_MS = 150;
const IDLE_MS = 10 * 60_000;

export function createTalkback({ adb, adbPath, espeakApk, screenChanged }) {
  const consoleLink = createConsole();
  let queue = Promise.resolve(), isOn = false, size, reader, readerPid, idle, lastSpoken = null;
  /** Spoken text with the time it was read. Only TalkBack speech lines are kept. */
  let spoken = [];

  async function screen() {
    if (size) return size;
    const out = await adb(["shell", "wm", "size"], { timeout: 5000 });
    const match = /(?:Override|Physical) size: (\d+)x(\d+)/.exec(out.split("\n").reverse().join("\n"));
    if (!match) throw new HttpError(503, "Could not read the screen size.", false);
    return size = { width: Number(match[1]), height: Number(match[2]) };
  }

  function stopReader() { reader?.kill(); reader = undefined; readerPid = undefined; clearTimeout(idle); }
  /** One logcat reader for TalkBack's process while TalkBack is in use. It stops after 10 min with no step. */
  function startReader(pid) {
    clearTimeout(idle);
    idle = setTimeout(stopReader, IDLE_MS);
    idle.unref?.();
    if (!/^\d+$/.test(pid ?? "")) return;
    if (reader && readerPid === pid) return;
    reader?.kill();
    const child = spawn(adbPath, ["-s", EMULATOR_SERIAL, "logcat", "-v", "tag", "-T", "1", `--pid=${pid}`], { stdio: ["ignore", "pipe", "ignore"] });
    reader = child; readerPid = pid;
    let rest = "";
    child.stdout.setEncoding("utf8").on("data", data => {
      const parts = (rest + data).split("\n");
      rest = parts.pop() ?? "";
      for (const text of parts.map(spokenText).filter(Boolean)) spoken.push({ at: Date.now(), text });
      if (spoken.length > 400) spoken = spoken.slice(-200);
    });
    child.on("error", () => {});
    child.on("close", () => { if (reader === child) { reader = undefined; readerPid = undefined; } });
  }

  /** What TalkBack said after `since`: wait for the first line, then a short tail. */
  async function heard(since) {
    const end = since + SPEECH_WAIT_MS;
    let first;
    while (Date.now() < end) {
      first ??= spoken.find(s => s.at >= since)?.at;
      if (first && Date.now() >= first + SPEECH_TAIL_MS) break;
      await sleep(20);
    }
    const texts = spoken.filter(s => s.at >= since).map(s => s.text);
    if (texts.length) lastSpoken = texts.at(-1);
    return texts;
  }

  /**
   * eSpeak NG, if boot.sh did not install it (a phone booted before this runner, or a failed install).
   * Returns a note for the reply when TalkBack will be silent, else undefined.
   */
  async function ensureEspeak() {
    const VOICES = "/data/user_de/0/com.reecedunn.espeak/app_voices/espeak-ng-data/version";
    const has = await adb(["shell", "pm path com.reecedunn.espeak >/dev/null 2>&1 && echo yes || echo no"], { timeout: 5000 });
    if (has.trim() !== "yes") {
      if (!espeakApk || !existsSync(espeakApk)) return "eSpeak NG is not in this codespace, so TalkBack is silent. spoken still works.";
      try { await adb(["install", "-r", espeakApk], { timeout: 120_000 }); }
      catch { return "eSpeak NG did not install, so TalkBack is silent. spoken still works."; }
    }
    await adb(["shell", `su 0 test -f ${VOICES} || { am start -W -n com.reecedunn.espeak/.DownloadVoiceData >/dev/null 2>&1; for i in 1 2 3 4 5 6 7 8 9 10; do su 0 test -f ${VOICES} && break; sleep 0.5; done; dumpsys window | grep mCurrentFocus | grep -q DownloadVoiceData && input keyevent BACK; }; true`], { timeout: 20_000 });
    return undefined;
  }

  async function act({ action, x, y }) {
    if (!ACTIONS.includes(action)) throw new HttpError(400, `action must be one of ${ACTIONS.join(", ")}.`, false);
    const start = Date.now();
    if (action === "on") {
      const engineNote = await ensureEspeak();
      const out = await adb(["shell", `${onScript()}; sleep 1; pidof ${TALKBACK_PACKAGE} || true`], { timeout: 20_000 });
      const [level, engine, pid] = out.trim().split("\n").slice(-3).map(s => s.trim());
      startReader(pid);
      isOn = true;
      return { action, on: true, speech_text: level === "1", engine: engine && engine !== "null" ? engine : null, ...(engineNote ? { engine_note: engineNote } : {}), ms: Date.now() - start };
    }
    if (action === "off") {
      await adb(["shell", "settings put secure enabled_accessibility_services ''; settings put secure accessibility_enabled 0"], { timeout: 10_000 });
      isOn = false;
      stopReader();
      consoleLink.close();
      return { action, on: false, ms: Date.now() - start };
    }
    if (action === "status") {
      const out = await adb(["shell", "settings get secure enabled_accessibility_services; settings get secure tts_default_synth"], { timeout: 5000 });
      const [services = "", engine = ""] = out.split("\n").map(s => s.trim());
      isOn = services.includes("talkback");
      return { action, on: isOn, engine: engine && engine !== "null" ? engine : null, last_spoken: lastSpoken };
    }
    const [services = "", pid] = (await adb(["shell", `settings get secure enabled_accessibility_services; pidof ${TALKBACK_PACKAGE} || true`], { timeout: 5000 })).split("\n").map(s => s.trim());
    isOn = services.includes("talkback");
    if (!isOn) throw new HttpError(409, "TalkBack is off. Send {\"action\":\"on\"} first.", false);
    startReader(pid);
    const screenSize = await screen();
    const point = action === "focus" ? { x: Number(x), y: Number(y) } : undefined;
    if (point && !(point.x >= 0 && point.x < screenSize.width && point.y >= 0 && point.y < screenSize.height)) {
      throw new HttpError(400, `x and y must be on the screen (${screenSize.width}x${screenSize.height}).`, false);
    }
    screenChanged();
    const sent = Date.now();
    await play(consoleLink, gesture(action, screenSize, point));
    screenChanged();
    const texts = await heard(sent);
    return { action, spoken: texts.length ? texts.join(" ") : null, ms: Date.now() - start };
  }

  return {
    run(body = {}) {
      const work = queue.then(() => act(body));
      queue = work.catch(() => {});
      return work.catch(error => {
        if (error instanceof HttpError) throw error;
        consoleLink.close();
        throw new HttpError(503, `TalkBack step failed: ${error.message}`, "unknown");
      });
    },
    /** True when the last TalkBack step saw TalkBack on. The /adb reply passes it on for the tap hint. */
    isOn: () => isOn,
    /** A new emulator: the console and the screen size may change. */
    reset() { consoleLink.close(); stopReader(); size = undefined; isOn = false; },
  };
}
