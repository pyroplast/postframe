"use client";
import { z } from "zod";
import { styleSchema, type StyleOptions } from "@/lib/render/options";
import { readJson, writeJson } from "./storage";
import { IS_STATIC, api } from "@/lib/runtime";

export interface Preset {
  name: string;
  style: StyleOptions;
  updatedAt: string;
}

const KEY = "pf:presets";
const DEFAULT_KEY = "pf:preset-default";

export function listPresets(): Preset[] {
  return readJson<Preset[]>(KEY, []);
}

/** Best-effort copy to the server so the REST API can use `?preset=name`. */
async function syncToServer(presets: Preset[]) {
  if (IS_STATIC) return;
  try {
    await fetch(api("/api/presets"), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ presets, defaultName: getDefaultPresetName() }) });
  } catch {
    /* offline: local copy is the source of truth */
  }
}

export function savePreset(name: string, style: StyleOptions): Preset[] {
  const list = listPresets().filter((p) => p.name !== name);
  list.push({ name, style, updatedAt: new Date().toISOString() });
  list.sort((a, b) => a.name.localeCompare(b.name));
  writeJson(KEY, list);
  void syncToServer(list);
  return list;
}

export function deletePreset(name: string): Preset[] {
  const list = listPresets().filter((p) => p.name !== name);
  writeJson(KEY, list);
  if (getDefaultPresetName() === name) setDefaultPresetName(undefined);
  void syncToServer(list);
  return list;
}

export function getDefaultPresetName(): string | undefined {
  return readJson<string | undefined>(DEFAULT_KEY, undefined);
}

export function setDefaultPresetName(name: string | undefined): void {
  writeJson(DEFAULT_KEY, name ?? null);
  void syncToServer(listPresets());
}

const fileSchema = z.object({
  format: z.literal("postframe-presets"),
  version: z.literal(1),
  presets: z.array(z.object({ name: z.string().min(1).max(80), style: z.unknown(), updatedAt: z.string().optional() })),
});

export function exportPresetsJson(): string {
  return JSON.stringify({ format: "postframe-presets", version: 1, presets: listPresets() }, null, 2);
}

/** Validates every style; invalid presets are reported, not imported. */
export function importPresetsJson(json: string): { imported: number; errors: string[] } {
  const parsed = fileSchema.parse(JSON.parse(json));
  const errors: string[] = [];
  let list = listPresets();
  let imported = 0;
  for (const p of parsed.presets) {
    const r = styleSchema.safeParse(p.style);
    if (!r.success) {
      errors.push(`${p.name}: ${r.error.issues[0]?.message ?? "invalid"}`);
      continue;
    }
    list = list.filter((x) => x.name !== p.name);
    list.push({ name: p.name, style: r.data, updatedAt: new Date().toISOString() });
    imported++;
  }
  writeJson(KEY, list);
  void syncToServer(list);
  return { imported, errors };
}
