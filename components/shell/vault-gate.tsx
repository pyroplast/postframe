"use client";
import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createVault, registerUnlockRequester, unlockVault, vaultExists } from "@/lib/client/vault";
import { inputCls } from "@/components/editor/controls";

/** Global passphrase prompt. Any code can await ensureUnlocked() and this dialog answers it. */
export function VaultGate() {
  const [reason, setReason] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    registerUnlockRequester(
      (r) =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setReason(r);
        }),
    );
    return () => registerUnlockRequester(null);
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setReason(null);
  };

  return (
    <Dialog open={reason !== null} onOpenChange={(o) => !o && close(false)}>
      <DialogContent className="sm:max-w-sm">
        <UnlockForm inDialog reason={reason ?? ""} onDone={() => close(true)} onCancel={() => close(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function UnlockForm({ reason, onDone, onCancel, inDialog = false }: { reason: string; onDone: () => void; onCancel?: () => void; inDialog?: boolean }) {
  const Title = inDialog ? DialogTitle : "h2";
  const Desc = inDialog ? DialogDescription : "p";
  const Head = inDialog ? DialogHeader : "div";
  const Foot = inDialog ? DialogFooter : "div";
  const exists = vaultExists();
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!exists && pass !== confirm) return setError("Passphrases don't match.");
    setBusy(true);
    try {
      if (exists) await unlockVault(pass);
      else await createVault(pass);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid="vault-form">
      <Head className="flex flex-col gap-2">
        <Title className="flex items-center gap-2 font-medium">
          <Lock className="size-4" /> {exists ? "Unlock your keys" : "Protect your keys"}
        </Title>
        <Desc className="text-sm text-muted-foreground">
          {reason ? `${reason} ` : ""}
          {exists
            ? "Your API keys are encrypted in this browser. Enter your passphrase to use them in this tab."
            : "Choose a passphrase. Keys are encrypted in this browser with AES-GCM (key derived with PBKDF2) and never leave it except to the provider you choose."}
        </Desc>
      </Head>
      <input type="password" autoFocus className={inputCls} placeholder="Passphrase" value={pass} onChange={(e) => setPass(e.target.value)} aria-label="Passphrase" autoComplete={exists ? "current-password" : "new-password"} />
      {!exists ? <input type="password" className={inputCls} placeholder="Repeat passphrase" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Repeat passphrase" autoComplete="new-password" /> : null}
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <Foot className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={busy || pass.length === 0} data-testid="vault-submit">
          {exists ? "Unlock" : "Create"}
        </Button>
      </Foot>
    </form>
  );
}
