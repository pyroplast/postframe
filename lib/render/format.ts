export function formatCount(n: number, locale = "en-US"): string {
  if (n < 1000) return String(n);
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function formatTimestamp(iso: string, timeZone = "UTC", locale = "en-US", short = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat(locale, { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: tz }).format(d);
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone: tz }).format(d);
  return short ? date : `${time} · ${date}`;
}

const STRONG_RTL = /[֐-׿؀-ۿ܀-ݏݐ-ݿࢠ-ࣿיִ-﷿ﹰ-﻿]/;
const STRONG_LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ぀-ヿ一-鿿가-힯]/;

/** True when the first strong directional character is right-to-left. */
export function isRtl(text: string): boolean {
  for (const ch of text.replace(/[@#$][\w]+/g, "").replace(/https?:\/\/\S+/g, "")) {
    if (STRONG_RTL.test(ch)) return true;
    if (STRONG_LTR.test(ch)) return false;
  }
  return false;
}
