// POST /talkback: state around talkback.mjs (screen size, console link, log reader, one action at a time).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { EMULATOR_SERIAL, TALKBACK_RATE, talkbackRatePercent } from "./contracts.mjs";
import { ACTIONS, TALKBACK_PACKAGE, createConsole, gesture, onScript, play, spokenText } from "./talkback.mjs";
import { HttpError } from "./routes.mjs";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SPEECH_WAIT_MS = 1500;
/** After the first spoken line, wait this long for more lines of the same step. */
const SPEECH_TAIL_MS = 150;
const IDLE_MS = 10 * 60_000;

/** The Piper voice (sherpa-onnx, phone/scripts/setup.sh). Installed on the first TalkBack on, not at boot. */
export const PIPER_PACKAGE = "com.k2fsa.sherpa.onnx.tts.engine";
/** How long "on" waits for the Piper install. The server gives /talkback 60 s; the on script needs up to 20 s. */
const PIPER_WAIT_MS = 30_000;

/** onSpoken({at, text}) gets each spoken line as it comes, for the recording's subtitles (recording.mjs). */
export function createTalkback({ adb, adbPath, espeakApk, piperApk, screenChanged, onSpoken = () => {} }) {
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
      for (const text of parts.map(spokenText).filter(Boolean)) {
        const line = { at: Date.now(), text };
        spoken.push(line);
        onSpoken(line);
      }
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
   * eSpeak NG, the fallback when Piper is missing, failed or still installs.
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

  /**
   * Piper state: "installed", "installing", "failed", "missing" (no APK in this codespace).
   * The install runs once per runner. "on" waits up to PIPER_WAIT_MS; a longer install goes on in
   * the background, and eSpeak speaks until the next "on".
   */
  let piper = { state: undefined, started: 0, ms: undefined, work: undefined, reported: false };
  async function ensurePiper() {
    if (piper.state === "installing") return piper.work;
    const has = await adb(["shell", `pm path ${PIPER_PACKAGE} >/dev/null 2>&1 && echo yes || echo no`], { timeout: 5000 });
    if (has.trim() === "yes") { piper.state = "installed"; return; }
    if (!piperApk || !existsSync(piperApk)) { piper.state = "missing"; return; }
    piper = { state: "installing", started: Date.now(), ms: undefined, work: undefined, reported: false };
    piper.work = adb(["install", "-r", piperApk], { timeout: 180_000 })
      .then(() => { piper.state = "installed"; }, () => { piper.state = "failed"; })
      .finally(() => { piper.ms = Date.now() - piper.started; });
    return piper.work;
  }
  /**
   * The voice part of a reply. `install` shows while Piper installs, and in the first "on" reply
   * after it ended (the server counts it once, lib/diagnostics/api-usage-route.ts).
   */
  function voice({ report = false } = {}) {
    const show = piper.started && (piper.state === "installing" || !piper.reported);
    if (show && report && piper.state !== "installing") piper.reported = true;
    const install = show ? { install: piper.state, ...(piper.ms !== undefined ? { install_ms: piper.ms } : { elapsed_ms: Date.now() - piper.started }) } : {};
    return { piper: piper.state ?? "unknown", ...install };
  }

  async function act({ action, x, y, rate }) {
    if (!ACTIONS.includes(action)) throw new HttpError(400, `action must be one of ${ACTIONS.join(", ")}.`, false);
    const start = Date.now();
    if (action === "on") {
      // Piper first. eSpeak only when Piper is not ready, so most phones never get eSpeak.
      await Promise.race([ensurePiper(), sleep(PIPER_WAIT_MS)]);
      let engineNote;
      if (piper.state !== "installed") {
        engineNote = await ensureEspeak();
        if (piper.state === "installing") engineNote ??= "The Piper voice is still installing. eSpeak speaks now. Send {\"action\":\"status\"}; when voice.piper is installed, send off, then on.";
        else engineNote ??= "The Piper voice is not available. eSpeak speaks.";
      }
      const out = await adb(["shell", `${onScript()}; sleep 1; echo pid=$(pidof ${TALKBACK_PACKAGE})`], { timeout: 25_000 });
      // Labeled lines: a missing value (no preferences file, no pid) cannot shift the others.
      const field = name => out.match(new RegExp(`^${name}=(.*)$`, "m"))?.[1]?.trim() ?? "";
      const [level, engine, pid] = [field("level"), field("engine"), field("pid") || undefined];
      startReader(pid);
      isOn = true;
      return { action, on: true, speech_text: level === "1", engine: engine && engine !== "null" ? engine : null, voice: voice({ report: true }), ...(engineNote ? { engine_note: engineNote } : {}), ms: Date.now() - start };
    }
    if (action === "off") {
      await adb(["shell", "settings put secure enabled_accessibility_services ''; settings put secure accessibility_enabled 0"], { timeout: 10_000 });
      isOn = false;
      stopReader();
      consoleLink.close();
      return { action, on: false, ms: Date.now() - start };
    }
    if (action === "status") {
      const out = await adb(["shell", "settings get secure enabled_accessibility_services; settings get secure tts_default_synth; settings get secure tts_default_rate"], { timeout: 5000 });
      const [services = "", engine = "", percent = ""] = out.split("\n").map(s => s.trim());
      isOn = services.includes("talkback");
      return { action, on: isOn, engine: engine && engine !== "null" ? engine : null, voice: voice(), rate: /^\d+$/.test(percent) ? Number(percent) / 100 : 1, last_spoken: lastSpoken };
    }
    // The speech rate of every TTS voice. Piper and eSpeak obey it at once: no TalkBack restart.
    if (action === "rate") {
      const percent = talkbackRatePercent(rate);
      if (percent === undefined) throw new HttpError(400, `rate must be a number from ${TALKBACK_RATE.min} to ${TALKBACK_RATE.max}. 1 is normal.`, false);
      await adb(["shell", `settings put secure tts_default_rate ${percent}`], { timeout: 5000 });
      return { action, rate: percent / 100, ms: Date.now() - start };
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
