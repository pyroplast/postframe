"use client";
import { useState } from "react";
import { Loader2, PlugZap, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PROVIDERS, type ModelConnector, type ProviderId } from "@/lib/ai/types";
import { callsFromBrowser } from "@/lib/ai/providers";
import { fetchModelsFromBrowser, formatUsage, testConnectorFromBrowser, type TestResult } from "@/lib/client/ai";
import { Field, Toggle, inputCls } from "@/components/editor/controls";
import { IS_STATIC } from "@/lib/runtime";

const EXAMPLES: { label: string; c: Partial<ModelConnector> }[] = [
  { label: "Claude", c: { id: "My Claude", provider: "anthropic", model: "claude-sonnet-5-5", capabilities: { vision: true, json: true } } },
  { label: "OpenAI", c: { id: "My OpenAI", provider: "openai", model: "gpt-5-mini", capabilities: { vision: true, json: true } } },
  { label: "Gemini", c: { id: "My Gemini", provider: "google", model: "gemini-2.5-flash", capabilities: { vision: true, json: true } } },
  { label: "OpenRouter", c: { id: "My OpenRouter", provider: "openrouter", model: "anthropic/claude-sonnet-5.5", capabilities: { vision: false, json: true } } },
  { label: "Ollama (local)", c: { id: "Local Ollama", provider: "openai-compatible", baseUrl: "http://localhost:11434/v1", model: "llama3.2", capabilities: { vision: false, json: false } } },
  { label: "LM Studio", c: { id: "LM Studio", provider: "openai-compatible", baseUrl: "http://localhost:1234/v1", model: "", capabilities: { vision: false, json: false } } },
];

function headersToText(h?: Record<string, string>) {
  return Object.entries(h ?? {})
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}
function textToHeaders(t: string): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const line of t.split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return Object.keys(out).length ? out : undefined;
}

export function ConnectorForm({ initial, existingIds, onSave, onCancel }: { initial?: ModelConnector; existingIds: string[]; onSave: (c: ModelConnector) => Promise<void>; onCancel: () => void }) {
  const [c, setC] = useState<ModelConnector>(
    initial ?? { id: "", provider: "anthropic", model: PROVIDERS.anthropic.defaultModel, capabilities: { vision: true, json: true }, callFrom: "auto" },
  );
  const [headersText, setHeadersText] = useState(headersToText(initial?.headers));
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<"test" | "models" | "save" | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);
  const [error, setError] = useState<string>();
  const set = (p: Partial<ModelConnector>) => setC((x) => ({ ...x, ...p }));
  const full = (): ModelConnector => ({ ...c, id: c.id.trim(), model: c.model.trim(), transcriptionModel: c.transcriptionModel?.trim() || undefined, baseUrl: c.baseUrl?.trim() || undefined, apiKey: c.apiKey?.trim() || undefined, headers: textToHeaders(headersText), origin: "browser" });
  const nameTaken = !!c.id.trim() && c.id.trim() !== initial?.id && existingIds.includes(c.id.trim());
  const relayInStatic = IS_STATIC && !callsFromBrowser(full());

  async function run<T>(kind: "test" | "models", fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(kind);
    setError(undefined);
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="connector-form">
      {!initial ? (
        <div className="flex flex-wrap gap-1.5">
          <span className="self-center text-xs text-muted-foreground">Start from:</span>
          {EXAMPLES.map((e) => (
            <Button key={e.label} variant="outline" size="xs" onClick={() => setC((x) => ({ ...x, ...e.c, apiKey: x.apiKey }) as ModelConnector)}>
              {e.label}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <input className={inputCls} value={c.id} onChange={(e) => set({ id: e.target.value })} placeholder="My Claude" name="connector-name" />
        </Field>
        <Field label="Provider">
          <select
            className={inputCls}
            value={c.provider}
            name="connector-provider"
            onChange={(e) => {
              const p = e.target.value as ProviderId;
              set({ provider: p, model: PROVIDERS[p].defaultModel, baseUrl: p === "openai-compatible" ? "http://localhost:11434/v1" : undefined });
            }}
          >
            {(Object.keys(PROVIDERS) as ProviderId[]).map((p) => (
              <option key={p} value={p}>
                {PROVIDERS[p].label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={c.provider === "openai-compatible" ? "Base URL" : "Base URL (optional, for gateways)"} hint={c.provider === "openai-compatible" ? "Ollama: http://localhost:11434/v1 · LM Studio: http://localhost:1234/v1 · Azure: https://<resource>.openai.azure.com/openai/v1" : undefined}>
        <input className={inputCls} value={c.baseUrl ?? ""} onChange={(e) => set({ baseUrl: e.target.value })} placeholder={c.provider === "openai-compatible" ? "http://localhost:11434/v1" : "Default"} name="connector-baseurl" />
      </Field>
      <Field label="Model">
        <div className="flex gap-2">
          <input className={inputCls} value={c.model} onChange={(e) => set({ model: e.target.value })} list="pf-models" name="connector-model" />
          <datalist id="pf-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <Button
            type="button"
            variant="outline"
            className="h-9"
            onClick={async () => {
              const list = await run("models", () => fetchModelsFromBrowser(full()));
              if (list) setModels(list);
            }}
            disabled={busy !== null}
          >
            {busy === "models" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Fetch models
          </Button>
        </div>
        {models.length ? <span className="text-xs text-muted-foreground">{models.length} models found. Start typing to pick one.</span> : null}
      </Field>
      <Field label={PROVIDERS[c.provider].keyRequired ? "API key" : "API key (optional for local endpoints)"} hint={`Get one at ${PROVIDERS[c.provider].docs}`}>
        <input type="password" className={inputCls} value={c.apiKey ?? ""} onChange={(e) => set({ apiKey: e.target.value })} autoComplete="off" name="connector-key" />
      </Field>
      {c.provider === "openai" || c.provider === "groq" || c.provider === "openai-compatible" ? (
        <Field label="Transcription model (optional, for video subtitles)" hint={c.provider === "openai-compatible" ? "Only if this server has an /audio/transcriptions endpoint (e.g. a local Whisper server)." : c.provider === "openai" ? "Default: whisper-1" : "Default: whisper-large-v3-turbo"}>
          <input className={inputCls} value={c.transcriptionModel ?? ""} onChange={(e) => set({ transcriptionModel: e.target.value || undefined })} name="connector-stt" />
        </Field>
      ) : null}
      <Field label="Extra headers (one per line, Name: value)">
        <textarea className={`${inputCls} h-16 py-1.5 font-mono text-xs`} value={headersText} onChange={(e) => setHeadersText(e.target.value)} placeholder="api-key: …" />
      </Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle label="Supports images (vision)" checked={c.capabilities.vision} onChange={(vision) => set({ capabilities: { ...c.capabilities, vision } })} />
        <Toggle label="Reliable JSON output" checked={c.capabilities.json} onChange={(json) => set({ capabilities: { ...c.capabilities, json } })} />
      </div>
      <Field label="Send requests from" hint={callsFromBrowser(full()) ? "Requests go straight from your browser to the provider." : "Requests go through this app's stateless relay (/api/ai), which never stores or logs the key."}>
        <select className={inputCls} value={c.callFrom ?? "auto"} onChange={(e) => set({ callFrom: e.target.value as ModelConnector["callFrom"] })}>
          <option value="auto">Automatic</option>
          <option value="browser">My browser (direct)</option>
          {!IS_STATIC ? <option value="relay">This server (relay)</option> : null}
        </select>
      </Field>
      {relayInStatic ? <p className="text-xs text-amber-600">This provider doesn&apos;t allow browser calls, and the static demo has no relay. Self-host PostFrame to use it.</p> : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {test ? (
        <p className="rounded-md bg-muted px-3 py-2 text-sm" data-testid="connector-test-result">
          <strong>{test.latencyMs} ms</strong> · “{test.reply}” · <span className="text-muted-foreground">{formatUsage(test)}</span>
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="outline"
          data-testid="connector-test"
          disabled={busy !== null || !c.model}
          onClick={async () => {
            setTest(null);
            const r = await run("test", () => testConnectorFromBrowser(full()));
            if (r) setTest(r);
          }}
        >
          {busy === "test" ? <Loader2 className="animate-spin" /> : <PlugZap />} Test
        </Button>
        <Button
          data-testid="connector-save"
          disabled={busy !== null || !c.id.trim() || !c.model.trim() || nameTaken}
          onClick={async () => {
            setBusy("save");
            try {
              await onSave(full());
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(null);
            }
          }}
        >
          Save
        </Button>
      </div>
      {nameTaken ? <p className="text-xs text-destructive">A connector with this name already exists.</p> : null}
    </div>
  );
}
