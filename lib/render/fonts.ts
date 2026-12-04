import type { Font } from "satori";

export interface FontFile {
  file: string;
  name: string;
  weight: 400 | 600 | 700;
}

const INTER_SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "vietnamese"] as const;

/**
 * Bundled fonts (public/fonts). Each subset gets a unique family name: satori keeps
 * one font per name+weight, and falls back across all loaded fonts per glyph.
 */
export const FONT_FILES: FontFile[] = [
  ...INTER_SUBSETS.flatMap((s) =>
    ([400, 600, 700] as const).map((w) => ({ file: `inter-${s}-${w}.ttf`, name: `Inter ${s}`, weight: w })),
  ),
  { file: "noto-sans-arabic-400.ttf", name: "Noto Sans Arabic", weight: 400 },
  { file: "noto-sans-arabic-700.ttf", name: "Noto Sans Arabic", weight: 700 },
  { file: "noto-sans-hebrew-400.ttf", name: "Noto Sans Hebrew", weight: 400 },
  { file: "noto-sans-hebrew-700.ttf", name: "Noto Sans Hebrew", weight: 700 },
  { file: "noto-sans-symbols-symbols-400.ttf", name: "Noto Sans Symbols", weight: 400 },
];

/** Monochrome emoji font, used only when color emoji images are unavailable (offline / static demo). */
export const MONO_EMOJI_FONT: FontFile = { file: "noto-emoji-400.ttf", name: "Noto Emoji", weight: 400 };

export async function loadFontSet(read: (file: string) => Promise<ArrayBuffer>, files: FontFile[]): Promise<Font[]> {
  return Promise.all(files.map(async (f) => ({ name: f.name, weight: f.weight, style: "normal" as const, data: await read(f.file) })));
}
