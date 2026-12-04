"use client";
import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSecret } from "@/lib/client/secrets";
import { inputCls } from "./controls";

interface UnsplashPhoto {
  id: string;
  urls: { small: string; regular: string };
  user: { name: string; links: { html: string } };
  links: { download_location: string };
  alt_description?: string;
}

/** Optional Unsplash search, using the user's own access key (called straight from the browser). */
export function UnsplashPicker({ onPick }: { onPick: (url: string) => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<UnsplashPhoto[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "nokey" | "error">("idle");
  async function search() {
    const key = await getSecret("unsplash");
    if (!key) return setState("nokey");
    setState("loading");
    try {
      const r = await fetch(`https://api.unsplash.com/search/photos?per_page=12&orientation=squarish&query=${encodeURIComponent(q)}`, { headers: { Authorization: `Client-ID ${key}` } });
      if (!r.ok) throw new Error(String(r.status));
      setItems(((await r.json()) as { results: UnsplashPhoto[] }).results);
      setState("idle");
    } catch {
      setState("error");
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-2">
      <div className="flex gap-2">
        <input className={inputCls} placeholder="Search Unsplash" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} aria-label="Search Unsplash" />
        <Button variant="secondary" size="icon" className="size-9" aria-label="Search" onClick={search} disabled={!q.trim() || state === "loading"}>
          <Search />
        </Button>
      </div>
      {state === "nokey" ? (
        <p className="text-xs text-muted-foreground">
          Add your own Unsplash access key in <Link className="underline" href="/settings">Settings</Link> to search photos.
        </p>
      ) : null}
      {state === "error" ? <p className="text-xs text-destructive">Unsplash search failed. Check your key.</p> : null}
      {items.length ? (
        <div className="grid grid-cols-3 gap-1.5">
          {items.map((p) => (
            <button
              key={p.id}
              title={`Photo by ${p.user.name} on Unsplash`}
              onClick={async () => {
                onPick(p.urls.regular);
                const key = await getSecret("unsplash");
                // Unsplash API guidelines: report the download.
                if (key) fetch(p.links.download_location, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => undefined);
              }}
              className="group relative aspect-square overflow-hidden rounded"
            >
              <img src={p.urls.small} alt={p.alt_description ?? ""} className="size-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 text-[10px] text-white opacity-0 group-hover:opacity-100">{p.user.name}</span>
            </button>
          ))}
        </div>
      ) : null}
      {items.length ? <p className="text-[10px] text-muted-foreground">Photos from Unsplash. Credit the photographer when you publish.</p> : null}
    </div>
  );
}
