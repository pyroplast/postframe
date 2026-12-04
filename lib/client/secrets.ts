"use client";
import { ensureUnlocked, isUnlocked, vaultData, vaultExists } from "./vault";

/** The X token is only used when the vault is already unlocked (fetching never prompts). */
export async function getXToken(): Promise<string | undefined> {
  return isUnlocked() ? vaultData()?.secrets.x || undefined : undefined;
}

export async function getSecret(name: "unsplash" | "x"): Promise<string | undefined> {
  if (!vaultExists()) return undefined;
  if (!(await ensureUnlocked(`Unlock your keys to use your ${name === "unsplash" ? "Unsplash" : "X"} key.`))) return undefined;
  return vaultData()?.secrets[name] || undefined;
}
