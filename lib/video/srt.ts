export interface Cue {
  start: number;
  end: number;
  text: string;
}

const TIME = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

function toSeconds(t: string): number {
  const m = TIME.exec(t);
  if (!m) return NaN;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000;
}

/** Parses SRT or WebVTT text. Cues without valid times are skipped. */
export function parseSubtitles(src: string): Cue[] {
  const blocks = src.replace(/\r/g, "").replace(/^﻿/, "").replace(/^WEBVTT[^\n]*\n/, "").split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const b of blocks) {
    const lines = b.split("\n").filter((l) => l.trim() !== "");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, z] = lines[i].split("-->");
    const start = toSeconds(a);
    const end = toSeconds(z);
    const text = lines.slice(i + 1).join("\n").replace(/<[^>]+>/g, "").trim();
    if (Number.isFinite(start) && Number.isFinite(end) && end > start && text) cues.push({ start, end, text });
  }
  return cues.sort((x, y) => x.start - y.start);
}

function stamp(t: number): string {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");
}

/**
 * Turns cues into back-to-back segments covering [0, duration]: gaps become
 * empty segments, overlaps are trimmed. Used to build one subtitle image track.
 */
export function cueTimeline(cues: Cue[], duration: number): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  let t = 0;
  for (const c of cues) {
    const start = Math.max(t, Math.min(c.start, duration));
    const end = Math.min(c.end, duration);
    if (end <= start) continue;
    if (start > t + 0.01) out.push({ text: "", start: t, end: start });
    out.push({ text: c.text, start, end });
    t = end;
  }
  if (t < duration) out.push({ text: "", start: t, end: duration });
  return out;
}
