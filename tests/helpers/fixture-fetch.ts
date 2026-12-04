import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { FetchFn } from "@/lib/sources/types";

const FIX = join(__dirname, "..", "fixtures");

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** A fetch that serves recorded fixtures and never touches the network. */
export function fixtureFetch(opts: { log?: string[] } = {}): FetchFn {
  return async (input: string) => {
    const url = new URL(input);
    opts.log?.push(url.hostname + url.pathname);
    if (url.hostname === "cdn.syndication.twimg.com") {
      const id = url.searchParams.get("id") ?? "";
      const f = join(FIX, "syndication", `${id}.json`);
      if (!existsSync(f)) return new Response("<html>not found</html>", { status: 404, headers: { "content-type": "text/html" } });
      return json(JSON.parse(readFileSync(f, "utf8")));
    }
    if (url.hostname === "api.x.com") {
      const m = url.pathname.match(/\/2\/tweets\/(\d+)$/);
      if (m) {
        const f = join(FIX, "xapi", `${m[1]}.json`);
        if (!existsSync(f)) return json({ errors: [{ detail: "Not found" }] });
        return json(JSON.parse(readFileSync(f, "utf8")));
      }
      return json({ meta: { result_count: 0 } });
    }
    if (url.hostname === "publish.twitter.com") {
      const target = url.searchParams.get("url") ?? "";
      const id = target.split("/").pop() ?? "";
      const f = join(FIX, "oembed", `${id}.json`);
      if (!existsSync(f)) return new Response("", { status: 404 });
      return json(JSON.parse(readFileSync(f, "utf8")));
    }
    throw new Error(`Unexpected network call in test: ${input}`);
  };
}
