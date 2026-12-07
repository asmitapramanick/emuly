// WebVTT for the notes of a screen recording (GET /v1/phones/:id/recording/notes?format=vtt).
// Each note shows until the next note, or for DEFAULT_CUE_S after the last one (cut at the video end).

export type RecordingNote = { t_s: number; text: string };

const DEFAULT_CUE_S = 3;

/** 61.5 -> "00:01:01.500" */
function vttTime(seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (value: number, size = 2) => String(value).padStart(size, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

export function notesVtt(notes: RecordingNote[], durationMs?: number) {
  const end = durationMs === undefined ? Infinity : durationMs / 1000;
  const cues = notes.map((note, index) => {
    const next = notes[index + 1]?.t_s ?? Math.min(note.t_s + DEFAULT_CUE_S, Math.max(end, note.t_s + 0.5));
    const stop = Math.max(next, note.t_s + 0.1);
    // A blank line or "-->" inside a cue would end it or break it.
    const text = note.text.replace(/\r?\n\s*\r?\n/g, "\n").replaceAll("-->", "->");
    return `${index + 1}\n${vttTime(note.t_s)} --> ${vttTime(stop)}\n${text}`;
  });
  return ["WEBVTT", ...cues].join("\n\n") + "\n";
}

/** 61.5 -> "00:01:01,500" (SRT uses a comma). */
const srtTime = (seconds: number) => vttTime(seconds).replace(".", ",");

/**
 * SRT subtitles of what TalkBack spoke during a recording (GET .../recording/notes?format=srt).
 * A line shows until the next line, or for about the time it takes to say it (1 s + 60 ms a
 * character, at most 6 s), and never past the video end.
 */
export function spokenSrt(lines: RecordingNote[], durationMs?: number) {
  const end = durationMs === undefined ? Infinity : durationMs / 1000;
  // A blank line inside a cue ends it early, so join lines. A cue with no text, or one that starts
  // at or after the video end, breaks some players (ffmpeg drops it and renumbers).
  const kept = lines.map(line => ({ t_s: line.t_s, text: line.text.replace(/\s*\r?\n\s*/g, " ").trim() }))
    .filter(line => line.text && line.t_s < end);
  const cues = kept.map((line, index) => {
    const said = Math.min(6, 1 + line.text.length * 0.06);
    const next = kept[index + 1]?.t_s ?? Infinity;
    const stop = Math.max(Math.min(line.t_s + said, next, end), Math.min(line.t_s + 0.1, end));
    return `${index + 1}\n${srtTime(line.t_s)} --> ${srtTime(stop)}\n${line.text}`;
  });
  return cues.length ? cues.join("\n\n") + "\n" : "";
}
