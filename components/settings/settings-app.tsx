"use client";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { KeyRound, Lock, Pencil, Plus, Server, Trash2, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PROVIDERS, TASKS, type ModelConnector, type TaskId } from "@/lib/ai/types";
import { callsFromBrowser } from "@/lib/ai/providers";
import { useConnectors } from "@/lib/client/ai";
import { getAssignments, isUnlocked, lockVault, resetVault, setAssignments, subscribeVault, updateVault, vaultData, vaultExists, vaultVersion } from "@/lib/client/vault";
import { UnlockForm } from "@/components/shell/vault-gate";
import { Field, inputCls } from "@/components/editor/controls";
import { ConnectorForm } from "./connector-form";
import { ApiKeysCard } from "./api-keys-card";
import { IS_STATIC } from "@/lib/runtime";

export function SettingsApp() {
  useSyncExternalStore(subscribeVault, vaultVersion, () => 0);
  const unlocked = isUnlocked();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 pb-16">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Connect your own models and keys. PostFrame has no hosted model and no paid tier.</p>
      </div>
      <KeyStorageCard />
      {unlocked ? (
        <>
          <ModelsCard />
          <AssignmentsCard />
          <OtherKeysCard />
        </>
      ) : (
        <>
          <Card>
            <CardContent className="pt-6">
              <UnlockForm reason="" onDone={() => toast.success("Keys unlocked for this tab")} />
            </CardContent>
          </Card>
          <ServerOnlyList />
        </>
      )}
      {!IS_STATIC ? <ApiKeysCard /> : null}
    </div>
  );
}

function KeyStorageCard() {
  const unlocked = isUnlocked();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4" /> Where your keys live
        </CardTitle>
        <CardDescription>Pick what fits you. You can use both.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="rounded-lg border p-3">
          <p className="flex items-center gap-2 font-medium">
            <Globe className="size-4" /> Browser only (default)
          </p>
          <p className="mt-1 text-muted-foreground">
            Keys are encrypted in this browser with your passphrase (AES-GCM, PBKDF2) and decrypted only in memory. Anthropic, OpenAI, Gemini, OpenRouter and local endpoints are called straight from your browser. Mistral and Groq don&apos;t allow that, so your browser sends the key with each request to this app&apos;s stateless relay, which uses it once and never stores or logs it.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant={unlocked ? "default" : "secondary"}>{unlocked ? "Unlocked in this tab" : vaultExists() ? "Locked" : "Not set up"}</Badge>
            {unlocked ? (
              <Button size="xs" variant="outline" onClick={lockVault}>
                <Lock /> Lock now
              </Button>
            ) : null}
            {vaultExists() ? (
              <Button
                size="xs"
                variant="ghost"
                className="text-destructive"
                onClick={() => {
                  if (confirm("Delete every key and connector stored in this browser? This cannot be undone.")) resetVault();
                }}
              >
                Forget all keys
              </Button>
            ) : null}
          </div>
        </div>
        <div className="rounded-lg border p-3">
          <p className="flex items-center gap-2 font-medium">
            <Server className="size-4" /> Server (single-user self-hosting)
          </p>
          <p className="mt-1 text-muted-foreground">
            Set <code>ANTHROPIC_API_KEY</code>, <code>OPENAI_API_KEY</code>, <code>OPENAI_COMPATIBLE_BASE_URL</code> and friends in <code>.env</code>. They appear below as read-only server connectors and are also used by the REST API and MCP server. The keys never reach the browser.
            {IS_STATIC ? " (Not available in the static demo.)" : ""}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function ServerOnlyList() {
  const { connectors } = useConnectors();
  const server = connectors.filter((c) => c.origin === "server");
  if (!server.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Server connectors</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {server.map((c) => (
          <ConnectorRow key={c.id} name={c.id} provider={c.provider} model={c.model} badge="server" />
        ))}
      </CardContent>
    </Card>
  );
}

function ConnectorRow({ name, provider, model, badge, onEdit, onDelete, where }: { name: string; provider: ModelConnector["provider"]; model: string; badge: string; onEdit?: () => void; onDelete?: () => void; where?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-2" data-testid="connector-row">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {PROVIDERS[provider].label} · {model}
          {where ? ` · ${where}` : ""}
        </p>
      </div>
      <Badge variant="outline">{badge}</Badge>
      {onEdit ? (
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${name}`} onClick={onEdit}>
          <Pencil />
        </Button>
      ) : null}
      {onDelete ? (
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`} onClick={onDelete}>
          <Trash2 />
        </Button>
      ) : null}
    </div>
  );
}

function ModelsCard() {
  const { connectors } = useConnectors();
  const mine = vaultData()?.connectors ?? [];
  const [editing, setEditing] = useState<ModelConnector | "new" | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Models</CardTitle>
        <CardDescription>Add a connector for any provider, or a local OpenAI-compatible endpoint (Ollama, LM Studio, vLLM, LiteLLM, Azure).</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {mine.map((c) => (
          <ConnectorRow
            key={c.id}
            name={c.id}
            provider={c.provider}
            model={c.model}
            badge="browser"
            where={callsFromBrowser(c) ? "direct" : "via relay"}
            onEdit={() => setEditing(c)}
            onDelete={async () => {
              if (!confirm(`Delete connector "${c.id}"?`)) return;
              await updateVault((d) => ({ ...d, connectors: d.connectors.filter((x) => x.id !== c.id) }));
            }}
          />
        ))}
        {connectors
          .filter((c) => c.origin === "server")
          .map((c) => (
            <ConnectorRow key={c.id} name={c.id} provider={c.provider} model={c.model} badge="server · read-only" />
          ))}
        {connectors.length === 0 ? <p className="text-sm text-muted-foreground">No models yet. AI buttons will say “Connect a model in Settings” until you add one.</p> : null}
        <Button className="self-start" onClick={() => setEditing("new")} data-testid="add-connector">
          <Plus /> Add connector
        </Button>
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Add connector" : "Edit connector"}</DialogTitle>
          </DialogHeader>
          {editing !== null ? (
            <ConnectorForm
              initial={editing === "new" ? undefined : editing}
              existingIds={[...mine.map((c) => c.id), ...connectors.filter((c) => c.origin === "server").map((c) => c.id)]}
              onCancel={() => setEditing(null)}
              onSave={async (c) => {
                const prevId = editing === "new" ? undefined : editing.id;
                await updateVault((d) => ({ ...d, connectors: [...d.connectors.filter((x) => x.id !== prevId), c] }));
                toast.success(`Saved "${c.id}"`);
                setEditing(null);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function AssignmentsCard() {
  const { connectors } = useConnectors();
  const a = getAssignments();
  if (connectors.length === 0) return null;
  const options = [{ value: "", label: "Use default" }, ...connectors.map((c) => ({ value: c.id, label: `${c.id} (${c.model})` }))];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Which model does what</CardTitle>
        <CardDescription>Choose a default, and optionally a different connector per task (e.g. a cheap local model for captions, a vision model for alt text).</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <Field label="Default connector">
          <select className={inputCls} value={a.default ?? ""} data-testid="default-connector" onChange={(e) => setAssignments({ ...a, default: e.target.value || undefined })}>
            <option value="">First available</option>
            {connectors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} ({c.model})
              </option>
            ))}
          </select>
        </Field>
        {([...(Object.keys(TASKS) as TaskId[]), "transcribe"] as const).map((t) => (
          <Field key={t} label={t === "transcribe" ? "Transcription (video subtitles)" : TASKS[t].label}>
            <select className={inputCls} value={a.tasks[t] ?? ""} onChange={(e) => setAssignments({ ...a, tasks: { ...a.tasks, [t]: e.target.value || undefined } })}>
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </CardContent>
    </Card>
  );
}

function OtherKeysCard() {
  const d = vaultData();
  const [x, setX] = useState(d?.secrets.x ?? "");
  const [unsplash, setUnsplash] = useState(d?.secrets.unsplash ?? "");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Other keys</CardTitle>
        <CardDescription>Stored in the same encrypted vault.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Field label="X API v2 bearer token (optional)" hint="Enables full long posts, view counts and better thread fetching. Used only while your keys are unlocked, and sent per request to this app's post fetcher, which forwards it only to api.x.com.">
          <input type="password" className={inputCls} value={x} onChange={(e) => setX(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Unsplash access key (optional)" hint="Enables background photo search. Called straight from your browser.">
          <input type="password" className={inputCls} value={unsplash} onChange={(e) => setUnsplash(e.target.value)} autoComplete="off" />
        </Field>
        <Button
          className="self-start"
          onClick={async () => {
            await updateVault((v) => ({ ...v, secrets: { x: x.trim() || undefined, unsplash: unsplash.trim() || undefined } }));
            toast.success("Keys saved");
          }}
        >
          Save keys
        </Button>
      </CardContent>
    </Card>
  );
}
