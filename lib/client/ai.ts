"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { TaskIO } from "@/lib/ai/tasks";
import { AiError, type ModelConnector, type TaskId, type TaskResult } from "@/lib/ai/types";
import { callsFromBrowser } from "@/lib/ai/providers";
import { IS_STATIC, api } from "@/lib/runtime";
import { connectorIndex, ensureUnlocked, getAssignments, subscribeVault, vaultData, vaultVersion, type ConnectorSummary } from "./vault";

export interface AvailableConnector extends Omit<ConnectorSummary, "hasKey"> {
  origin: "browser" | "server";
}

let serverList: Promise<AvailableConnector[]> | undefined;
export function fetchServerConnectors(force = false): Promise<AvailableConnector[]> {
  if (IS_STATIC) return Promise.resolve([]);
  if (!serverList || force) {
    serverList = fetch(api("/api/ai/server-connectors"))
      .then((r) => (r.ok ? (r.json() as Promise<{ connectors: Omit<ModelConnector, "apiKey">[] }>) : { connectors: [] }))
      .then((j) => j.connectors.map((c) => ({ id: c.id, provider: c.provider, model: c.model, baseUrl: c.baseUrl, capabilities: c.capabilities, origin: "server" as const })))
      .catch(() => []);
  }
  return serverList;
}

/** All connectors the user can pick: browser vault connectors + read-only server connectors. */
export function useConnectors(): { connectors: AvailableConnector[]; loading: boolean } {
  useSyncExternalStore(subscribeVault, vaultVersion, () => 0);
  const [server, setServer] = useState<AvailableConnector[] | null>(null);
  useEffect(() => {
    let live = true;
    fetchServerConnectors().then((s) => {
      if (live) setServer(s);
    });
    return () => {
      live = false;
    };
  }, []);
  const local: AvailableConnector[] = connectorIndex().map(({ hasKey: _h, ...c }) => ({ ...c, origin: "browser" }));
  return { connectors: [...local, ...(server ?? [])], loading: server === null };
}

export function pickConnectorId(task: TaskId | "transcribe", available: AvailableConnector[]): string | undefined {
  const a = getAssignments();
  const ids = new Set(available.map((c) => c.id));
  const want = a.tasks[task] ?? a.default;
  if (want && ids.has(want)) return want;
  return available[0]?.id;
}

export async function fullConnector(id: string): Promise<ModelConnector> {
  if (id.startsWith("server:")) {
    const s = (await fetchServerConnectors()).find((c) => c.id === id);
    if (!s) throw new AiError(`Server connector ${id} is not available.`, "config");
    return { ...s, origin: "server" };
  }
  if (!(await ensureUnlocked("Unlock your keys to use your model."))) throw new AiError("Your keys are locked.", "config");
  const c = vaultData()?.connectors.find((x) => x.id === id);
  if (!c) throw new AiError(`Connector "${id}" not found.`, "config");
  return { ...c, origin: "browser" };
}

export interface RunOptions {
  connectorId?: string;
  onText?: (delta: string) => void;
  signal?: AbortSignal;
}

export type RunResult<T extends TaskId> = TaskResult<TaskIO[T]["output"]> & { connector: { id: string; provider: string; model: string } };

type RelayEvent<T extends TaskId> =
  | { type: "text"; delta: string }
  | { type: "result"; result: RunResult<T> }
  | { type: "error"; error: string; kind: AiError["kind"] };

async function relay<T extends TaskId>(task: T, input: TaskIO[T]["input"], c: ModelConnector, o: RunOptions): Promise<RunResult<T>> {
  if (IS_STATIC) {
    throw new AiError(`"${c.id}" needs the server relay, which the static demo doesn't have. Use a provider that allows browser calls (Anthropic, OpenAI, Gemini, OpenRouter, or a local endpoint).`, "config");
  }
  const payload = c.origin === "server" ? { connectorId: c.id } : { connector: c };
  const res = await fetch(api("/api/ai"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...payload, task, input, stream: true }),
    signal: o.signal,
  });
  if (!res.ok || !res.body) {
    const j = (await res.json().catch(() => ({}))) as { error?: string; kind?: AiError["kind"] };
    throw new AiError(j.error ?? `Relay error (HTTP ${res.status}).`, j.kind ?? "unknown");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let finished = false;
  while (!finished) {
    const chunk = await reader.read();
    finished = chunk.done;
    buf += chunk.value ?? "";
    let nl = buf.indexOf("\n");
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      nl = buf.indexOf("\n");
      if (!line) continue;
      const ev = JSON.parse(line) as RelayEvent<T>;
      if (ev.type === "text") o.onText?.(ev.delta);
      else if (ev.type === "result") return ev.result;
      else throw new AiError(ev.error, ev.kind);
    }
  }
  throw new AiError("The relay closed the connection early.", "server");
}

/** Runs a task with the user's connector: straight from the browser when allowed, else via the relay. */
export async function runTask<T extends TaskId>(task: T, input: TaskIO[T]["input"], o: RunOptions = {}): Promise<RunResult<T>> {
  const available: AvailableConnector[] = [
    ...connectorIndex().map(({ hasKey: _h, ...c }) => ({ ...c, origin: "browser" as const })),
    ...(await fetchServerConnectors()),
  ];
  const id = o.connectorId ?? pickConnectorId(task, available);
  if (!id) throw new AiError("Connect a model in Settings first.", "config");
  const c = await fullConnector(id);
  if (callsFromBrowser(c)) {
    const { generate } = await import("@/lib/ai/generate");
    const r = await generate({ task, input, connector: c, onText: o.onText, signal: o.signal, browser: true });
    return { ...r, connector: { id: c.id, provider: c.provider, model: c.model } };
  }
  return relay(task, input, c, o);
}

export interface TestResult {
  reply: string;
  latencyMs: number;
  costUsd?: number;
  usage: { inputTokens?: number; outputTokens?: number };
}

export async function testConnectorFromBrowser(c: ModelConnector): Promise<TestResult> {
  if (callsFromBrowser(c)) {
    const { testConnector } = await import("@/lib/ai/generate");
    return testConnector(c, { browser: true });
  }
  if (IS_STATIC) throw new AiError("This provider needs the server relay (not available in the static demo).", "config");
  const r = await fetch(api("/api/ai/test"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(c.origin === "server" ? { connectorId: c.id } : { connector: c }),
  });
  const j = (await r.json()) as TestResult & { error?: string; kind?: AiError["kind"] };
  if (!r.ok) throw new AiError(j.error ?? "Test failed", j.kind ?? "unknown");
  return j;
}

export async function fetchModelsFromBrowser(c: ModelConnector): Promise<string[]> {
  if (callsFromBrowser(c)) {
    try {
      const { listModels } = await import("@/lib/ai/providers");
      return await listModels(c);
    } catch (e) {
      if (IS_STATIC) throw e;
    }
  }
  const r = await fetch(api("/api/ai/models"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(c.origin === "server" ? { connectorId: c.id } : { connector: c }),
  });
  const j = (await r.json()) as { models?: string[]; error?: string };
  if (!r.ok) throw new Error(j.error ?? "Could not list models");
  return j.models ?? [];
}

export function formatUsage(r: { usage: { inputTokens?: number; outputTokens?: number }; costUsd?: number; latencyMs: number }): string {
  const parts = [`${r.usage.inputTokens ?? "?"} in / ${r.usage.outputTokens ?? "?"} out tokens`, `${(r.latencyMs / 1000).toFixed(1)} s`];
  if (r.costUsd != null) parts.push(`≈ $${r.costUsd < 0.01 ? r.costUsd.toFixed(4) : r.costUsd.toFixed(3)}`);
  return parts.join(" · ");
}
