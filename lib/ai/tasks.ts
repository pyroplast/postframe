import { z } from "zod";
import type { ModelMessage } from "ai";
import type { PostEntity } from "@/lib/post/types";
import { GRADIENT_PRESETS } from "@/lib/render/options";
import type { ModelConnector, TaskId } from "./types";
import { TRANSLATE_SYSTEM, translatePrompt } from "./prompts/translate";
import { CAPTION_SYSTEM, captionPrompt } from "./prompts/caption";
import { ALT_TEXT_SYSTEM, altTextPrompt } from "./prompts/alt-text";
import { CAROUSEL_SYSTEM, carouselPrompt } from "./prompts/carousel-plan";
import { HOOK_SUMMARY_SYSTEM, hookSummaryPrompt } from "./prompts/hook-summary";
import { STYLE_SYSTEM, stylePrompt } from "./prompts/style-suggestion";

/** Thrown by a task's parser when the model output is unusable; triggers a retry with feedback. */
export class InvalidOutputError extends Error {}

export interface TaskDef<I, O> {
  id: TaskId;
  input: z.ZodType<I>;
  messages: (input: I, c: ModelConnector) => { system: string; messages: ModelMessage[] };
  parse: (text: string, input: I) => O;
  maxAttempts: number;
}

/** Pulls the first JSON object out of a model reply (tolerates code fences and chatter). */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new InvalidOutputError("The reply did not contain a JSON object.");
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (e) {
    throw new InvalidOutputError(`The reply was not valid JSON: ${(e as Error).message}`);
  }
}

function parseWith<T>(schema: z.ZodType<T>, text: string): T {
  const r = schema.safeParse(extractJson(text));
  if (!r.success) throw new InvalidOutputError(`The JSON did not match the schema: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return r.data;
}

const user = (text: string): ModelMessage[] => [{ role: "user", content: text }];

/* ---------------- translate ---------------- */

const entitySchema = z.object({ type: z.enum(["mention", "hashtag", "url", "cashtag"]), start: z.number(), end: z.number(), text: z.string(), href: z.string() });
export const translateInput = z.object({
  posts: z.array(z.object({ id: z.string(), text: z.string(), entities: z.array(entitySchema).default([]) })).min(1).max(60),
  targetLanguage: z.string().min(2).max(40),
});
export type TranslateInput = z.infer<typeof translateInput>;
export interface TranslateOutput {
  sourceLanguage: string;
  posts: { id: string; text: string; entities: PostEntity[] }[];
}

/** Replaces entities with ⟦n⟧ tokens so the model cannot alter them. */
export function protect(text: string, entities: PostEntity[]): { masked: string; tokens: PostEntity[] } {
  const cps = Array.from(text);
  const sorted = [...entities].sort((a, b) => a.start - b.start);
  let out = "";
  let pos = 0;
  sorted.forEach((e, i) => {
    out += cps.slice(pos, e.start).join("") + `⟦${i}⟧`;
    pos = e.end;
  });
  out += cps.slice(pos).join("");
  return { masked: out, tokens: sorted };
}

export function restore(masked: string, tokens: PostEntity[]): { text: string; entities: PostEntity[] } {
  let text = "";
  let len = 0;
  const entities: PostEntity[] = [];
  const re = /⟦(\d+)⟧/g;
  let last = 0;
  for (const m of masked.matchAll(re)) {
    const before = masked.slice(last, m.index);
    text += before;
    len += Array.from(before).length;
    const t = tokens[Number(m[1])];
    if (t) {
      const l = Array.from(t.text).length;
      entities.push({ ...t, start: len, end: len + l });
      text += t.text;
      len += l;
    }
    last = (m.index ?? 0) + m[0].length;
  }
  text += masked.slice(last);
  return { text, entities };
}

const translateSchema = z.object({ sourceLanguage: z.string().default("the original language"), translations: z.array(z.string()) });

const translateTask: TaskDef<TranslateInput, TranslateOutput> = {
  id: "translate",
  input: translateInput,
  maxAttempts: 3,
  messages: (i) => {
    const items = i.posts.map((p) => protect(p.text, p.entities as PostEntity[]).masked);
    return { system: TRANSLATE_SYSTEM, messages: user(translatePrompt(items, i.targetLanguage)) };
  },
  parse: (text, i) => {
    const out = parseWith(translateSchema, text);
    if (out.translations.length !== i.posts.length) throw new InvalidOutputError(`Expected ${i.posts.length} translations, got ${out.translations.length}.`);
    const posts = i.posts.map((p, n) => {
      const { tokens } = protect(p.text, p.entities as PostEntity[]);
      const t = out.translations[n];
      for (let k = 0; k < tokens.length; k++) {
        const count = t.split(`⟦${k}⟧`).length - 1;
        if (count !== 1) throw new InvalidOutputError(`Item ${n + 1}: token ⟦${k}⟧ must appear exactly once (found ${count}).`);
      }
      return { id: p.id, ...restore(t, tokens) };
    });
    return { sourceLanguage: out.sourceLanguage, posts };
  },
};

/* ---------------- caption ---------------- */

export const captionInput = z.object({
  text: z.string().min(1),
  author: z.string(),
  handle: z.string(),
  platform: z.enum(["instagram", "tiktok", "linkedin"]),
  tone: z.string().min(2).max(40).default("friendly"),
  hashtags: z.boolean().default(true),
  language: z.string().optional(),
});
export type CaptionInput = z.infer<typeof captionInput>;
const captionSchema = z.object({ variants: z.array(z.object({ caption: z.string().min(1), hashtags: z.array(z.string()).default([]) })).min(1) });
export type CaptionOutput = { variants: { caption: string; hashtags: string[] }[] };

const captionTask: TaskDef<CaptionInput, CaptionOutput> = {
  id: "caption",
  input: captionInput,
  maxAttempts: 3,
  messages: (i) => ({ system: CAPTION_SYSTEM, messages: user(captionPrompt(i)) }),
  parse: (text, i) => {
    const out = parseWith(captionSchema, text);
    const variants = out.variants.slice(0, 3).map((v) => ({
      caption: v.caption.trim(),
      hashtags: i.hashtags ? v.hashtags.map((h) => `#${h.replace(/^#+/, "").replace(/\s+/g, "")}`).filter((h) => h.length > 1) : [],
    }));
    if (variants.length < 3) throw new InvalidOutputError(`Expected 3 variants, got ${variants.length}.`);
    return { variants };
  },
};

/* ---------------- alt text ---------------- */

export const altTextInput = z.object({
  text: z.string(),
  author: z.string(),
  handle: z.string(),
  media: z.array(z.string()).default([]),
  quoted: z.string().optional(),
  style: z.string().default("a post card"),
  /** PNG of the exported image as a data: URI; used when the connector supports vision. */
  imageDataUri: z.string().startsWith("data:image/").optional(),
});
export type AltTextInput = z.infer<typeof altTextInput>;

const altTask: TaskDef<AltTextInput, { alt: string; usedVision: boolean }> = {
  id: "alt-text",
  input: altTextInput,
  maxAttempts: 3,
  messages: (i, c) => {
    const prompt = altTextPrompt(i);
    if (c.capabilities.vision && i.imageDataUri) {
      const [head, b64] = i.imageDataUri.split(",");
      const mediaType = head.slice(5).split(";")[0];
      return {
        system: ALT_TEXT_SYSTEM,
        messages: [{ role: "user", content: [{ type: "image", image: b64, mediaType }, { type: "text", text: prompt }] }],
      };
    }
    return { system: ALT_TEXT_SYSTEM, messages: user(prompt) };
  },
  parse: (text) => {
    const out = parseWith(z.object({ alt: z.string().min(10) }), text);
    return { alt: out.alt.trim().slice(0, 2000), usedVision: false };
  },
};

/* ---------------- carousel planner ---------------- */

export const carouselInput = z.object({
  posts: z.array(z.object({ id: z.string(), text: z.string() })).min(1).max(60),
  maxChars: z.number().int().min(80).max(3000).default(420),
  title: z.boolean().default(true),
  summary: z.boolean().default(false),
});
export type CarouselInput = z.infer<typeof carouselInput>;
const carouselSchema = z.object({
  title: z.object({ title: z.string().min(1), subtitle: z.string().optional().nullable() }).nullable().optional(),
  slides: z.array(z.object({ items: z.array(z.object({ postId: z.string(), text: z.string().min(1) })).min(1) })).min(1),
  summary: z.string().nullable().optional(),
});
export interface CarouselPlan {
  title?: { title: string; subtitle?: string };
  slides: { items: { postId: string; text: string }[] }[];
  summary?: string;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

const carouselTask: TaskDef<CarouselInput, CarouselPlan> = {
  id: "carousel-plan",
  input: carouselInput,
  maxAttempts: 3,
  messages: (i) => ({ system: CAROUSEL_SYSTEM, messages: user(carouselPrompt(i)) }),
  parse: (text, i) => {
    const out = parseWith(carouselSchema, text);
    const ids = new Set(i.posts.map((p) => p.id));
    for (const s of out.slides) for (const it of s.items) if (!ids.has(it.postId)) throw new InvalidOutputError(`Unknown postId "${it.postId}".`);
    // Every post must be fully covered, in order.
    for (const p of i.posts) {
      const joined = norm(out.slides.flatMap((s) => s.items.filter((x) => x.postId === p.id).map((x) => x.text)).join(" "));
      if (joined.length < norm(p.text).length * 0.9) throw new InvalidOutputError(`Post ${p.id} is missing text in the plan.`);
    }
    const tooLong = out.slides.findIndex((s) => s.items.reduce((n, x) => n + x.text.length, 0) > i.maxChars * 1.15);
    if (tooLong >= 0) throw new InvalidOutputError(`Slide ${tooLong + 1} exceeds ${i.maxChars} characters.`);
    return {
      title: i.title && out.title ? { title: out.title.title, subtitle: out.title.subtitle ?? undefined } : undefined,
      slides: out.slides,
      summary: i.summary ? (out.summary ?? undefined) : undefined,
    };
  },
};

/* ---------------- hook & summary ---------------- */

export const hookInput = z.object({ author: z.string(), handle: z.string(), texts: z.array(z.string()).min(1).max(60) });
export type HookInput = z.infer<typeof hookInput>;
const hookTask: TaskDef<HookInput, { hook: string; summary: string }> = {
  id: "hook-summary",
  input: hookInput,
  maxAttempts: 3,
  messages: (i) => ({ system: HOOK_SUMMARY_SYSTEM, messages: user(hookSummaryPrompt(i)) }),
  parse: (text) => parseWith(z.object({ hook: z.string().min(2).max(140), summary: z.string().min(2).max(400) }), text),
};

/* ---------------- style suggestion ---------------- */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const styleSuggestionSchema = z.object({
  theme: z.enum(["light", "dim", "dark"]),
  layout: z.enum(["classic", "minimal", "quote", "bubble"]).optional(),
  background: z.discriminatedUnion("type", [
    z.object({ type: z.literal("gradient"), angle: z.number().min(0).max(360), stops: z.array(hex).min(2).max(5) }),
    z.object({ type: z.literal("solid"), color: hex }),
    z.object({ type: z.literal("preset"), id: z.enum(GRADIENT_PRESETS.map((p) => p.id) as [string, ...string[]]) }),
  ]),
  reason: z.string().max(200).default(""),
});
export type StyleSuggestion = z.infer<typeof styleSuggestionSchema>;
export const styleInput = z.object({ text: z.string().min(1) });
export type StyleInput = z.infer<typeof styleInput>;

const styleTask: TaskDef<StyleInput, StyleSuggestion> = {
  id: "style-suggestion",
  input: styleInput,
  maxAttempts: 3,
  messages: (i) => ({ system: STYLE_SYSTEM, messages: user(stylePrompt({ text: i.text, presets: GRADIENT_PRESETS.map((p) => p.id) })) }),
  parse: (text) => parseWith(styleSuggestionSchema, text),
};

/** Converts a suggestion into a style patch for mergeStyle(). */
export function suggestionToPatch(s: StyleSuggestion): Record<string, unknown> {
  const bg =
    s.background.type === "preset"
      ? (() => {
          const p = GRADIENT_PRESETS.find((x) => x.id === (s.background as { id: string }).id)!;
          return { type: "gradient", gradient: { angle: p.angle, stops: [...p.stops] } };
        })()
      : s.background.type === "gradient"
        ? { type: "gradient", gradient: { angle: s.background.angle, stops: s.background.stops } }
        : { type: "solid", color: s.background.color };
  return { theme: s.theme, ...(s.layout ? { layout: s.layout } : {}), background: bg };
}

/* ---------------- registry ---------------- */

export interface TaskIO {
  translate: { input: z.input<typeof translateInput>; parsed: TranslateInput; output: TranslateOutput };
  caption: { input: z.input<typeof captionInput>; parsed: CaptionInput; output: CaptionOutput };
  "alt-text": { input: z.input<typeof altTextInput>; parsed: AltTextInput; output: { alt: string; usedVision: boolean } };
  "carousel-plan": { input: z.input<typeof carouselInput>; parsed: CarouselInput; output: CarouselPlan };
  "hook-summary": { input: z.input<typeof hookInput>; parsed: HookInput; output: { hook: string; summary: string } };
  "style-suggestion": { input: z.input<typeof styleInput>; parsed: StyleInput; output: StyleSuggestion };
}

export const TASK_DEFS: { [K in TaskId]: TaskDef<TaskIO[K]["parsed"], TaskIO[K]["output"]> } = {
  translate: translateTask,
  caption: captionTask,
  "alt-text": altTask,
  "carousel-plan": carouselTask,
  "hook-summary": hookTask,
  "style-suggestion": styleTask,
};
