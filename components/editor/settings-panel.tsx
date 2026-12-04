"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Upload, Star, Trash2, Save, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GRADIENT_PRESETS, SIZE_PRESETS, THEMES, type SizePresetId, type StyleOptions } from "@/lib/render/options";
import { deletePreset, exportPresetsJson, getDefaultPresetName, importPresetsJson, listPresets, savePreset, setDefaultPresetName, type Preset } from "@/lib/client/presets";
import { downloadBlob } from "@/lib/render/client";
import { ColorInput, Field, Range, Section, Segmented, Select, Toggle, inputCls } from "./controls";
import { UnsplashPicker } from "./unsplash-picker";

type Patch = (p: unknown) => void;

async function fileToDataUri(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}

export function SettingsPanel({ style, patch, setStyle }: { style: StyleOptions; patch: Patch; setStyle: (s: StyleOptions) => void }) {
  return (
    <div className="flex flex-col" data-testid="settings-panel">
      <LayoutSection style={style} patch={patch} />
      <VisibilitySection style={style} patch={patch} />
      <BackgroundSection style={style} patch={patch} />
      <SpacingSection style={style} patch={patch} />
      <BrandingSection style={style} patch={patch} />
      <SizeSection style={style} patch={patch} />
      <PresetsSection style={style} setStyle={setStyle} />
    </div>
  );
}

function LayoutSection({ style, patch }: { style: StyleOptions; patch: Patch }) {
  return (
    <Section title="Layout & theme" defaultOpen>
      <Select
        label="Layout"
        testId="layout-select"
        value={style.layout}
        onChange={(layout) => patch({ layout })}
        options={[
          { value: "classic", label: "Classic post" },
          { value: "minimal", label: "Minimal (text and author)" },
          { value: "quote", label: "Quote (big text)" },
          { value: "bubble", label: "Chat bubble" },
        ]}
      />
      <Segmented
        label="Theme"
        value={style.theme}
        onChange={(theme) => patch(theme === "custom" ? { theme, colors: style.theme === "custom" ? style.colors : THEMES[style.theme] } : { theme })}
        options={[
          { value: "light", label: "Light" },
          { value: "dim", label: "Dim" },
          { value: "dark", label: "Dark" },
          { value: "custom", label: "Custom" },
        ]}
      />
      {style.theme === "custom" ? (
        <div className="flex flex-col gap-2 rounded-lg border p-3">
          {(["card", "text", "muted", "accent", "border", "subtle"] as const).map((k) => (
            <ColorInput key={k} label={k[0].toUpperCase() + k.slice(1)} value={style.colors[k]} onChange={(v) => patch({ colors: { [k]: v } })} />
          ))}
        </div>
      ) : null}
      <Segmented
        label="Text alignment"
        value={style.align}
        onChange={(align) => patch({ align })}
        options={[
          { value: "left", label: "Left" },
          { value: "center", label: "Center" },
          { value: "right", label: "Right" },
        ]}
      />
      <Range label="Font scale" value={style.fontScale} min={0.6} max={2.5} step={0.05} onChange={(fontScale) => patch({ fontScale })} unit="×" />
    </Section>
  );
}

const METRIC_KEYS = ["replies", "reposts", "likes", "views", "bookmarks"] as const;

function VisibilitySection({ style, patch }: { style: StyleOptions; patch: Patch }) {
  const s = style.show;
  const anyMetric = METRIC_KEYS.some((k) => s[k]);
  return (
    <Section title="Show / hide">
      <Button variant="outline" size="sm" data-testid="hide-metrics" onClick={() => patch({ show: Object.fromEntries(METRIC_KEYS.map((k) => [k, !anyMetric])) })}>
        <EyeOff /> {anyMetric ? "Hide all metrics" : "Show all metrics"}
      </Button>
      <div className="grid grid-cols-1 gap-2.5">
        <Toggle label="Avatar" checked={s.avatar} onChange={(v) => patch({ show: { avatar: v } })} />
        <Toggle label="Verified badge" checked={s.verified} onChange={(v) => patch({ show: { verified: v } })} />
        <Toggle label="Timestamp" checked={s.timestamp} onChange={(v) => patch({ show: { timestamp: v } })} />
        <Toggle label="Replies" checked={s.replies} onChange={(v) => patch({ show: { replies: v } })} />
        <Toggle label="Reposts" checked={s.reposts} onChange={(v) => patch({ show: { reposts: v } })} />
        <Toggle label="Likes" checked={s.likes} onChange={(v) => patch({ show: { likes: v } })} />
        <Toggle label="Views" checked={s.views} onChange={(v) => patch({ show: { views: v } })} />
        <Toggle label="Bookmarks" checked={s.bookmarks} onChange={(v) => patch({ show: { bookmarks: v } })} />
        <Toggle label="Media" checked={s.media} onChange={(v) => patch({ show: { media: v } })} />
        <Toggle label="Quoted post" checked={s.quoted} onChange={(v) => patch({ show: { quoted: v } })} />
        <Toggle label="Link card" checked={s.card} onChange={(v) => patch({ show: { card: v } })} />
        <Toggle label="Reply context" checked={s.replyContext} onChange={(v) => patch({ show: { replyContext: v } })} />
        <Toggle label={'"Translated from" label'} checked={s.translatedLabel} onChange={(v) => patch({ show: { translatedLabel: v } })} />
      </div>
    </Section>
  );
}

function BackgroundSection({ style, patch }: { style: StyleOptions; patch: Patch }) {
  const b = style.background;
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Section title="Background" defaultOpen>
      <Segmented
        label="Type"
        value={b.type}
        onChange={(type) => patch({ background: { type } })}
        options={[
          { value: "gradient", label: "Gradient" },
          { value: "solid", label: "Solid" },
          { value: "image", label: "Image" },
          { value: "none", label: "None" },
        ]}
      />
      {b.type === "solid" ? <ColorInput label="Color" value={b.color} onChange={(color) => patch({ background: { color } })} /> : null}
      {b.type === "gradient" ? (
        <>
          <div className="grid grid-cols-5 gap-2" role="list" aria-label="Gradient presets">
            {GRADIENT_PRESETS.map((g) => {
              const active = g.stops.join() === b.gradient.stops.join() && g.angle === b.gradient.angle;
              return (
                <button
                  key={g.id}
                  title={g.name}
                  aria-label={`${g.name} gradient`}
                  onClick={() => patch({ background: { gradient: { angle: g.angle, stops: [...g.stops] } } })}
                  className={`aspect-square rounded-lg border-2 ${active ? "border-primary" : "border-transparent"}`}
                  style={{ backgroundImage: `linear-gradient(${g.angle}deg, ${g.stops.join(", ")})` }}
                />
              );
            })}
          </div>
          <Range label="Angle" value={b.gradient.angle} min={0} max={360} onChange={(angle) => patch({ background: { gradient: { angle } } })} unit="°" />
          <div className="flex flex-col gap-2">
            {b.gradient.stops.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="flex-1">
                  <ColorInput
                    label={`Stop ${i + 1}`}
                    value={c}
                    onChange={(v) => patch({ background: { gradient: { stops: b.gradient.stops.map((x, j) => (j === i ? v : x)) } } })}
                  />
                </div>
                {b.gradient.stops.length > 2 ? (
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove stop ${i + 1}`} onClick={() => patch({ background: { gradient: { stops: b.gradient.stops.filter((_, j) => j !== i) } } })}>
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            ))}
            {b.gradient.stops.length < 5 ? (
              <Button variant="outline" size="sm" onClick={() => patch({ background: { gradient: { stops: [...b.gradient.stops, b.gradient.stops[b.gradient.stops.length - 1]] } } })}>
                Add color stop
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      {b.type === "image" ? (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) patch({ background: { imageUrl: await fileToDataUri(f) } });
            }}
          />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload /> Upload image
          </Button>
          <div className="flex gap-2">
            <input className={inputCls} placeholder="https://… image URL" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Background image URL" />
            <Button variant="secondary" size="sm" className="h-9" onClick={() => url && patch({ background: { imageUrl: url } })}>
              Use
            </Button>
          </div>
          <UnsplashPicker onPick={(imageUrl) => patch({ background: { imageUrl } })} />
          <Range label="Darken" value={b.overlay} min={0} max={0.9} step={0.05} onChange={(overlay) => patch({ background: { overlay } })} />
        </>
      ) : null}
      {b.type === "none" ? <p className="text-xs text-muted-foreground">Exports a transparent PNG/WebP. JPEG gets a white background.</p> : null}
    </Section>
  );
}

function SpacingSection({ style, patch }: { style: StyleOptions; patch: Patch }) {
  return (
    <Section title="Spacing & shape">
      <Range label="Outer padding" value={style.padding} min={0} max={240} onChange={(padding) => patch({ padding })} unit="px" />
      <Range label="Card padding" value={style.cardPadding} min={8} max={96} onChange={(cardPadding) => patch({ cardPadding })} unit="px" />
      <Range label="Corner radius" value={style.radius} min={0} max={64} onChange={(radius) => patch({ radius })} unit="px" />
      <Range label="Card width" value={style.cardWidth} min={320} max={1400} step={10} onChange={(cardWidth) => patch({ cardWidth })} unit="px" />
      <Segmented
        label="Shadow"
        value={style.shadow}
        onChange={(shadow) => patch({ shadow })}
        options={[
          { value: "none", label: "None" },
          { value: "soft", label: "Soft" },
          { value: "strong", label: "Strong" },
        ]}
      />
    </Section>
  );
}

function BrandingSection({ style, patch }: { style: StyleOptions; patch: Patch }) {
  const br = style.branding;
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Section title="Branding">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) patch({ branding: { logoUrl: await fileToDataUri(f) } });
        }}
      />
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload /> {br.logoUrl ? "Replace logo" : "Upload logo"}
        </Button>
        {br.logoUrl ? (
          <Button variant="ghost" size="sm" onClick={() => patch({ branding: { logoUrl: "" } })}>
            Remove
          </Button>
        ) : null}
      </div>
      {br.logoUrl ? (
        <>
          <Select
            label="Logo position"
            value={br.logoPosition}
            onChange={(logoPosition) => patch({ branding: { logoPosition } })}
            options={[
              { value: "top-left", label: "Top left" },
              { value: "top-right", label: "Top right" },
              { value: "bottom-left", label: "Bottom left" },
              { value: "bottom-right", label: "Bottom right" },
            ]}
          />
          <Range label="Logo size" value={br.logoSize} min={16} max={240} onChange={(logoSize) => patch({ branding: { logoSize } })} unit="px" />
          <Range label="Logo opacity" value={br.logoOpacity} min={0} max={1} step={0.05} onChange={(logoOpacity) => patch({ branding: { logoOpacity } })} />
        </>
      ) : null}
      <Field label="Footer (handle or website)">
        <input className={inputCls} maxLength={120} value={br.footerText} placeholder="@yourhandle · yoursite.com" onChange={(e) => patch({ branding: { footerText: e.target.value } })} />
      </Field>
      <Toggle label={'"Made with PostFrame" watermark'} checked={br.watermark} onChange={(watermark) => patch({ branding: { watermark } })} />
    </Section>
  );
}

function SizeSection({ style, patch }: { style: StyleOptions; patch: Patch }) {
  return (
    <Section title="Output size" defaultOpen>
      <Select<SizePresetId>
        label="Size"
        testId="size-select"
        value={style.size.preset}
        onChange={(preset) => patch({ size: { preset } })}
        options={(Object.keys(SIZE_PRESETS) as SizePresetId[]).map((k) => ({ value: k, label: SIZE_PRESETS[k].label }))}
      />
      {style.size.preset === "custom" ? (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Width">
            <input type="number" className={inputCls} min={200} max={4096} value={style.size.width} onChange={(e) => patch({ size: { width: clamp(Number(e.target.value), 200, 4096) } })} />
          </Field>
          <Field label="Height">
            <input type="number" className={inputCls} min={200} max={4096} value={style.size.height} onChange={(e) => patch({ size: { height: clamp(Number(e.target.value), 200, 4096) } })} />
          </Field>
        </div>
      ) : null}
    </Section>
  );
}

function clamp(n: number, a: number, b: number) {
  return Number.isFinite(n) ? Math.min(b, Math.max(a, Math.round(n))) : a;
}

function PresetsSection({ style, setStyle }: { style: StyleOptions; setStyle: (s: StyleOptions) => void }) {
  const [presets, setPresets] = useState<Preset[]>(() => listPresets());
  const [name, setName] = useState("");
  const [def, setDef] = useState<string | undefined>(() => getDefaultPresetName());
  const importRef = useRef<HTMLInputElement>(null);
  return (
    <Section title="Presets">
      <div className="flex gap-2">
        <input className={inputCls} placeholder="Preset name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Preset name" />
        <Button
          size="sm"
          className="h-9"
          disabled={!name.trim()}
          onClick={() => {
            setPresets(savePreset(name.trim(), style));
            toast.success(`Saved preset "${name.trim()}"`);
            setName("");
          }}
        >
          <Save /> Save
        </Button>
      </div>
      {presets.length === 0 ? <p className="text-xs text-muted-foreground">No presets yet. Save the current style to reuse it later.</p> : null}
      <ul className="flex flex-col gap-1">
        {presets.map((p) => (
          <li key={p.name} className="flex items-center gap-1 rounded-md border px-2 py-1">
            <button className="flex-1 truncate text-left text-sm hover:underline" onClick={() => setStyle({ ...p.style, timeZone: style.timeZone })}>
              {p.name}
            </button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={def === p.name ? `Unset ${p.name} as default` : `Set ${p.name} as default`}
              onClick={() => {
                const next = def === p.name ? undefined : p.name;
                setDefaultPresetName(next);
                setDef(next);
              }}
            >
              <Star className={def === p.name ? "fill-amber-400 text-amber-500" : ""} />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${p.name}`} onClick={() => setPresets(deletePreset(p.name))}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => downloadBlob(new Blob([exportPresetsJson()], { type: "application/json" }), "postframe-presets.json")}>
          <Download /> Export JSON
        </Button>
        <input
          ref={importRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const r = importPresetsJson(await f.text());
              setPresets(listPresets());
              toast.success(`Imported ${r.imported} preset(s)`, { description: r.errors.join("\n") || undefined });
            } catch (err) {
              toast.error("Not a PostFrame presets file", { description: (err as Error).message });
            }
            e.target.value = "";
          }}
        />
        <Button variant="outline" size="sm" onClick={() => importRef.current?.click()}>
          <Upload /> Import
        </Button>
      </div>
    </Section>
  );
}
