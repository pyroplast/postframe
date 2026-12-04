"use client";
/**
 * Browser key vault. Model connectors (with API keys and gateway headers), the X token and the
 * Unsplash key are stored in localStorage encrypted with AES-GCM; the key is derived from the
 * user's passphrase with PBKDF2-SHA256 (310 000 iterations). The decrypted data only lives in memory.
 */
import type { ModelConnector, TaskId } from "@/lib/ai/types";
import { readJson, writeJson } from "./storage";

export interface VaultData {
  connectors: ModelConnector[];
  secrets: { x?: string; unsplash?: string };
}

interface Sealed {
  v: 1;
  salt: string;
  iv: string;
  data: string;
}

export interface ConnectorSummary {
  id: string;
  provider: ModelConnector["provider"];
  model: string;
  baseUrl?: string;
  capabilities: ModelConnector["capabilities"];
  callFrom?: ModelConnector["callFrom"];
  hasKey: boolean;
}

export interface Assignments {
  default?: string;
  tasks: Partial<Record<TaskId | "transcribe", string>>;
}

const VAULT_KEY = "pf:vault";
const INDEX_KEY = "pf:connectors";
const ASSIGN_KEY = "pf:ai-assign";
const ITERATIONS = 310_000;

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function seal(data: VaultData, key: CryptoKey, salt: Uint8Array): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(JSON.stringify(data)));
  return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) };
}

export async function unseal(s: Sealed, passphrase: string): Promise<{ data: VaultData; key: CryptoKey; salt: Uint8Array }> {
  const salt = unb64(s.salt);
  const key = await deriveKey(passphrase, salt);
  let pt: ArrayBuffer;
  try {
    pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv) as BufferSource }, key, unb64(s.data) as BufferSource);
  } catch {
    throw new Error("Wrong passphrase.");
  }
  return { data: JSON.parse(new TextDecoder().decode(pt)) as VaultData, key, salt };
}

/* ---------- in-memory session + subscriptions ---------- */

let session: { data: VaultData; key: CryptoKey; salt: Uint8Array } | null = null;
const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version++;
  listeners.forEach((l) => l());
}
export function subscribeVault(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function vaultVersion(): number {
  return version;
}

export function vaultExists(): boolean {
  return readJson<Sealed | null>(VAULT_KEY, null) !== null;
}
export function isUnlocked(): boolean {
  return session !== null;
}
export function vaultData(): VaultData | null {
  return session?.data ?? null;
}

export async function createVault(passphrase: string): Promise<void> {
  if (passphrase.length < 8) throw new Error("Use at least 8 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt);
  session = { data: { connectors: [], secrets: {} }, key, salt };
  writeJson(VAULT_KEY, await seal(session.data, key, salt));
  writeIndex();
  emit();
}

export async function unlockVault(passphrase: string): Promise<void> {
  const sealed = readJson<Sealed | null>(VAULT_KEY, null);
  if (!sealed) throw new Error("No vault yet.");
  session = await unseal(sealed, passphrase);
  writeIndex();
  emit();
}

export function lockVault(): void {
  session = null;
  emit();
}

/** Deletes every stored key and connector in this browser. */
export function resetVault(): void {
  session = null;
  localStorage.removeItem(VAULT_KEY);
  localStorage.removeItem(INDEX_KEY);
  emit();
}

export async function updateVault(fn: (d: VaultData) => VaultData): Promise<void> {
  if (!session) throw new Error("Unlock your keys first.");
  session = { ...session, data: fn(session.data) };
  writeJson(VAULT_KEY, await seal(session.data, session.key, session.salt));
  writeIndex();
  emit();
}

function writeIndex() {
  if (!session) return;
  const idx: ConnectorSummary[] = session.data.connectors.map((c) => ({
    id: c.id,
    provider: c.provider,
    model: c.model,
    baseUrl: c.baseUrl,
    capabilities: c.capabilities,
    callFrom: c.callFrom,
    hasKey: !!c.apiKey,
  }));
  writeJson(INDEX_KEY, idx);
}

/** Non-secret list of browser connectors, readable while locked. */
export function connectorIndex(): ConnectorSummary[] {
  return readJson<ConnectorSummary[]>(INDEX_KEY, []);
}

export function getAssignments(): Assignments {
  return readJson<Assignments>(ASSIGN_KEY, { tasks: {} });
}
export function setAssignments(a: Assignments): void {
  writeJson(ASSIGN_KEY, a);
  emit();
}

/* ---------- unlock prompt bridge (implemented by <VaultGate/>) ---------- */

type UnlockRequester = (reason: string) => Promise<boolean>;
let requester: UnlockRequester | null = null;
export function registerUnlockRequester(fn: UnlockRequester | null): void {
  requester = fn;
}
/** Resolves true when the vault is (or becomes) unlocked; asks the user if needed. */
export async function ensureUnlocked(reason: string): Promise<boolean> {
  if (session) return true;
  if (!vaultExists() || !requester) return false;
  return requester(reason);
}
