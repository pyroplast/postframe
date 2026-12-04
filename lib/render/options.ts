import { z } from "zod";

export const SIZE_PRESETS = {
  auto: { label: "Auto (fit content)", width: 0, height: 0 },
  "ig-square": { label: "Instagram square 1080×1080", width: 1080, height: 1080 },
  "ig-portrait": { label: "Instagram portrait 1080×1350", width: 1080, height: 1350 },
  story: { label: "Story / Reels / TikTok 1080×1920", width: 1080, height: 1920 },
  x: { label: "X 1600×900", width: 1600, height: 900 },
  linkedin: { label: "LinkedIn 1200×1200", width: 1200, height: 1200 },
  slide: { label: "Slide 1920×1080", width: 1920, height: 1080 },
  custom: { label: "Custom", width: 1200, height: 1200 },
} as const;
export type SizePresetId = keyof typeof SIZE_PRESETS;

export const GRADIENT_PRESETS = [
  { id: "sunrise", name: "Sunrise", angle: 135, stops: ["#FF9A62", "#FF5E7E", "#B44CF0"] },
  { id: "lagoon", name: "Lagoon", angle: 135, stops: ["#2BD2C9", "#2A7DE1"] },
  { id: "orchid", name: "Orchid", angle: 160, stops: ["#F7C6FF", "#B39CFF", "#7A8CFF"] },
  { id: "mint", name: "Mint", angle: 120, stops: ["#D8FFE9", "#8EE6C1", "#4CBFA6"] },
  { id: "ember", name: "Ember", angle: 145, stops: ["#3A0B0B", "#B3261E", "#F2994A"] },
  { id: "dusk", name: "Dusk", angle: 180, stops: ["#1E1B4B", "#6D28D9", "#F472B6"] },
  { id: "glacier", name: "Glacier", angle: 135, stops: ["#E8F1FF", "#B9D3F5", "#8AA8D6"] },
  { id: "citrus", name: "Citrus", angle: 120, stops: ["#FFF6B3", "#FFD25E", "#FF9F43"] },
  { id: "graphite", name: "Graphite", angle: 150, stops: ["#2B2F36", "#4A515C", "#1A1D22"] },
  { id: "aurora", name: "Aurora", angle: 125, stops: ["#0F2027", "#1F7A6D", "#7BE0AD"] },
] as const;

export const THEMES = {
  light: { card: "#FFFFFF", text: "#111418", muted: "#5B6672", border: "#E3E7EB", accent: "#2F6FEB", subtle: "#F4F6F8" },
  dim: { card: "#1B2430", text: "#EEF2F6", muted: "#95A3B3", border: "#2E3B4A", accent: "#5B9BFF", subtle: "#222D3A" },
  dark: { card: "#0B0D10", text: "#F1F3F5", muted: "#8A939C", border: "#24292F", accent: "#5B9BFF", subtle: "#14181C" },
} as const;
export type ThemeId = keyof typeof THEMES | "custom";

const color = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Use a hex color like #1A2B3C");
const corner = z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]);

export const styleSchema = z.object({
  theme: z.enum(["light", "dim", "dark", "custom"]).default("light"),
  colors: z
    .object({ card: color, text: color, muted: color, border: color, accent: color, subtle: color })
    .default({ ...THEMES.light }),
  layout: z.enum(["classic", "minimal", "quote", "bubble"]).default("classic"),
  show: z
    .object({
      avatar: z.boolean().default(true),
      verified: z.boolean().default(true),
      timestamp: z.boolean().default(true),
      replies: z.boolean().default(true),
      reposts: z.boolean().default(true),
      likes: z.boolean().default(true),
      views: z.boolean().default(true),
      bookmarks: z.boolean().default(false),
      media: z.boolean().default(true),
      quoted: z.boolean().default(true),
      card: z.boolean().default(true),
      replyContext: z.boolean().default(true),
      translatedLabel: z.boolean().default(true),
    })
    .default({
      avatar: true, verified: true, timestamp: true, replies: true, reposts: true, likes: true, views: true,
      bookmarks: false, media: true, quoted: true, card: true, replyContext: true, translatedLabel: true,
    }),
  background: z
    .object({
      type: z.enum(["solid", "gradient", "image", "none"]).default("gradient"),
      color: color.default("#E9EEF5"),
      gradient: z
        .object({ angle: z.number().min(0).max(360), stops: z.array(color).min(2).max(5) })
        .default({ angle: 135, stops: [...GRADIENT_PRESETS[1].stops] }),
      /** data: URI or https URL */
      imageUrl: z.string().max(15_000_000).optional(),
      overlay: z.number().min(0).max(0.9).default(0),
    })
    .default({ type: "gradient", color: "#E9EEF5", gradient: { angle: 135, stops: [...GRADIENT_PRESETS[1].stops] }, overlay: 0 }),
  padding: z.number().min(0).max(400).default(64),
  cardPadding: z.number().min(8).max(120).default(32),
  radius: z.number().min(0).max(80).default(24),
  cardWidth: z.number().min(280).max(1800).default(620),
  shadow: z.enum(["none", "soft", "strong"]).default("soft"),
  fontScale: z.number().min(0.6).max(2.5).default(1),
  align: z.enum(["left", "center", "right"]).default("left"),
  branding: z
    .object({
      logoUrl: z.string().max(5_000_000).optional(),
      logoPosition: corner.default("bottom-right"),
      logoOpacity: z.number().min(0).max(1).default(0.9),
      logoSize: z.number().min(16).max(400).default(56),
      footerText: z.string().max(120).default(""),
      watermark: z.boolean().default(false),
    })
    .default({ logoPosition: "bottom-right", logoOpacity: 0.9, logoSize: 56, footerText: "", watermark: false }),
  size: z
    .object({
      preset: z.enum(Object.keys(SIZE_PRESETS) as [SizePresetId, ...SizePresetId[]]).default("auto"),
      width: z.number().int().min(200).max(4096).default(1080),
      height: z.number().int().min(200).max(4096).default(1080),
    })
    .default({ preset: "auto", width: 1080, height: 1080 }),
  scale: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  /** IANA zone used to print timestamps, so browser and server output match. */
  timeZone: z.string().default("UTC"),
  locale: z.string().default("en-US"),
});

export type StyleOptions = z.infer<typeof styleSchema>;
export type StyleInput = z.input<typeof styleSchema>;

export const DEFAULT_STYLE: StyleOptions = styleSchema.parse({});

export function resolveStyle(input: unknown): StyleOptions {
  return styleSchema.parse(input ?? {});
}

/** Deep-merges a partial style over a base (used by presets, API query params and MCP). */
export function mergeStyle(base: StyleOptions, patch: unknown): StyleOptions {
  const merged = deepMerge(base as unknown as Record<string, unknown>, (patch ?? {}) as Record<string, unknown>);
  return styleSchema.parse(merged);
}

function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === undefined) continue;
    const av = out[k];
    if (v && typeof v === "object" && !Array.isArray(v) && av && typeof av === "object" && !Array.isArray(av)) {
      out[k] = deepMerge(av as Record<string, unknown>, v as Record<string, unknown>);
    } else out[k] = v;
  }
  return out;
}

export function themeColors(s: StyleOptions) {
  return s.theme === "custom" ? s.colors : THEMES[s.theme];
}

/** Canvas size in CSS pixels (before the ×scale factor). Height 0 means "fit content". */
export function canvasSize(s: StyleOptions): { width: number; height: number } {
  if (s.size.preset === "auto") return { width: s.cardWidth + s.padding * 2, height: 0 };
  if (s.size.preset === "custom") return { width: s.size.width, height: s.size.height };
  const p = SIZE_PRESETS[s.size.preset];
  return { width: p.width, height: p.height };
}
