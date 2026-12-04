"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, KeyRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, inputCls } from "@/components/editor/controls";
import { api } from "@/lib/runtime";

interface Key {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** REST API keys. Needs ADMIN_TOKEN on the server; the token is kept only in this component's memory. */
export function ApiKeysCard() {
  const [token, setToken] = useState("");
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const call = (method: string, path = "", body?: unknown) =>
    fetch(api(`/api/admin/keys${path}`), { method, headers: { "x-admin-token": token, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });

  async function load() {
    const r = await call("GET");
    const j = (await r.json()) as { keys?: Key[]; error?: string };
    if (!r.ok) return toast.error(j.error ?? "Could not load keys");
    setKeys(j.keys ?? []);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4" /> REST API keys
        </CardTitle>
        <CardDescription>
          For n8n, Make, Zapier, scripts and the MCP server. You can also run <code>npm run api-key -- create &quot;name&quot;</code> on the server. Managing keys here requires the <code>ADMIN_TOKEN</code> from your <code>.env</code>.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {keys === null ? (
          <div className="flex gap-2">
            <input type="password" className={inputCls} placeholder="ADMIN_TOKEN" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Admin token" autoComplete="off" />
            <Button variant="outline" className="h-9" onClick={load} disabled={!token}>
              Show keys
            </Button>
          </div>
        ) : (
          <>
            {created ? (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
                <p className="font-medium">Copy your new key now. It won&apos;t be shown again.</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate" data-testid="new-api-key">
                    {created}
                  </code>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(created);
                      toast.success("Copied");
                    }}
                  >
                    <Copy /> Copy
                  </Button>
                </div>
              </div>
            ) : null}
            <ul className="flex flex-col gap-1.5">
              {keys.map((k) => (
                <li key={k.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    <strong>{k.name}</strong> <code className="text-xs text-muted-foreground">{k.prefix}…</code>
                  </span>
                  <span className="text-xs text-muted-foreground">{k.revokedAt ? "revoked" : k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleDateString()}` : "never used"}</span>
                  {!k.revokedAt ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Revoke ${k.name}`}
                      onClick={async () => {
                        if (!confirm(`Revoke "${k.name}"? Apps using it will stop working.`)) return;
                        await call("DELETE", `?id=${k.id}`);
                        void load();
                      }}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Field label="New key name">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="n8n" />
              </Field>
              <Button
                className="h-9 self-end"
                disabled={!name.trim()}
                onClick={async () => {
                  const r = await call("POST", "", { name: name.trim() });
                  const j = (await r.json()) as { key?: string; error?: string };
                  if (!r.ok || !j.key) return toast.error(j.error ?? "Could not create key");
                  setCreated(j.key);
                  setName("");
                  void load();
                }}
              >
                Create key
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
