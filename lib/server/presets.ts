import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { mergeStyle, resolveStyle, styleSchema, type StyleOptions } from "@/lib/render/options";

export function listServerPresets(): { name: string; style: StyleOptions; isDefault: boolean; updatedAt: Date }[] {
  return getDb()
    .select()
    .from(schema.presets)
    .all()
    .flatMap((r) => {
      const s = styleSchema.safeParse(r.style);
      return s.success ? [{ name: r.name, style: s.data, isDefault: r.isDefault, updatedAt: r.updatedAt }] : [];
    });
}

/** Replaces all presets with the browser's list (the browser is the editor of presets). */
export function replacePresets(list: { name: string; style: unknown }[], defaultName?: string): number {
  const db = getDb();
  const rows = list.flatMap((p) => {
    const s = styleSchema.safeParse(p.style);
    return s.success ? [{ name: p.name.slice(0, 80), style: s.data, isDefault: p.name === defaultName, updatedAt: new Date() }] : [];
  });
  db.transaction((tx) => {
    tx.delete(schema.presets).run();
    if (rows.length) tx.insert(schema.presets).values(rows).run();
  });
  return rows.length;
}

export function findPreset(name: string): StyleOptions | undefined {
  const r = getDb().select().from(schema.presets).where(eq(schema.presets.name, name)).get();
  const s = r ? styleSchema.safeParse(r.style) : undefined;
  return s?.success ? s.data : undefined;
}

export function defaultPreset(): StyleOptions | undefined {
  return listServerPresets().find((p) => p.isDefault)?.style;
}

/**
 * Resolves the style of an API request: named preset (or the default preset), then `style`
 * overrides, then `size=WxH` and `theme` shortcuts. With `size` and no `scale`, output is exactly WxH.
 */
export function apiStyle(o: { preset?: string | null; style?: unknown; size?: string | null; theme?: string | null; scale?: number | null }): StyleOptions {
  let base: StyleOptions;
  if (o.preset) {
    const p = findPreset(o.preset);
    if (!p) throw Object.assign(new Error(`Unknown preset "${o.preset}". Save presets in the editor (they sync to the server).`), { status: 400 });
    base = p;
  } else base = defaultPreset() ?? resolveStyle({});
  let s = o.style ? mergeStyle(base, o.style) : base;
  if (o.size) {
    const m = /^(\d{2,4})x(\d{1,4})$/.exec(o.size);
    if (!m) throw Object.assign(new Error("size must look like 1080x1350 (or 1080x0 for automatic height)."), { status: 400 });
    const [w, h] = [Number(m[1]), Number(m[2])];
    s = mergeStyle(s, h === 0 ? { size: { preset: "auto" }, cardWidth: Math.max(240, w - s.padding * 2) } : { size: { preset: "custom", width: w, height: h } });
  }
  if (o.theme) s = mergeStyle(s, { theme: o.theme });
  // An explicit size means "give me exactly these pixels", so it defaults to scale 1.
  const scale = o.scale ?? (o.size ? 1 : undefined);
  if (scale) s = mergeStyle(s, { scale });
  return s;
}
