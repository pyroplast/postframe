import type { Metadata } from "next";
import { openApiSpec } from "@/lib/api/openapi";

export const metadata: Metadata = { title: "API & MCP" };

const BASE = "http://localhost:3000";
const CURL: Record<string, string> = {
  renderPostById: `curl -H "Authorization: Bearer $POSTFRAME_API_KEY" \\\n  "${BASE}/api/v1/render/20?format=png&size=1080x1350&theme=dark" -o post.png`,
  renderPost: `curl -H "Authorization: Bearer $POSTFRAME_API_KEY" -H "content-type: application/json" \\\n  -d '{"url":"https://x.com/jack/status/20","preset":"Brand","format":"webp"}' \\\n  ${BASE}/api/v1/render -o post.webp`,
  renderThread: `curl -H "Authorization: Bearer $POSTFRAME_API_KEY" -H "content-type: application/json" \\\n  -d '{"url":"https://x.com/user/status/123","output":"pdf","title":"Key ideas"}' \\\n  ${BASE}/api/v1/thread -o thread.pdf`,
  renderVideo: `curl -H "Authorization: Bearer $POSTFRAME_API_KEY" \\\n  -F 'payload={"url":"https://x.com/jack/status/20","options":{"duration":8,"animation":"typewriter"}}' \\\n  -F music=@track.mp3 ${BASE}/api/v1/video -o post.mp4`,
  runAiTask: `curl -H "Authorization: Bearer $POSTFRAME_API_KEY" -H "content-type: application/json" \\\n  -d '{"input":{"text":"just setting up my twttr","author":"jack","handle":"jack","platform":"linkedin"}}' \\\n  ${BASE}/api/v1/ai/caption`,
  getPost: `curl -H "Authorization: Bearer $POSTFRAME_API_KEY" ${BASE}/api/v1/post/20`,
};

const MCP_DESKTOP = `{
  "mcpServers": {
    "postframe": {
      "command": "npx",
      "args": ["-y", "postframe-mcp"],
      "env": { "POSTFRAME_URL": "${BASE}", "POSTFRAME_API_KEY": "pf_…" }
    }
  }
}`;
const MCP_CODE = `claude mcp add postframe --env POSTFRAME_URL=${BASE} --env POSTFRAME_API_KEY=pf_… -- npx -y postframe-mcp`;

type Op = { summary: string; operationId: string; parameters?: readonly { name: string; in: string; description?: string }[] };

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs leading-relaxed">{children}</pre>;
}

export default function DocsPage() {
  const spec = openApiSpec(BASE);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 pb-16">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">API & MCP</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The REST API and MCP server need a self-hosted PostFrame (they are not part of the static demo). Machine-readable spec: <a className="underline" href="/api/v1/openapi.json">/api/v1/openapi.json</a>.
        </p>
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Authentication</h2>
        <p className="text-sm">
          Create a key with <code>npm run api-key -- create &quot;my-automation&quot;</code> (or in Settings when <code>ADMIN_TOKEN</code> is set) and send it as <code>Authorization: Bearer pf_…</code>. Keys are stored hashed. Each key may make <code>API_RATE_LIMIT_PER_MINUTE</code> requests per minute (default 60); responses carry <code>X-RateLimit-*</code> headers.
        </p>
        <p className="text-sm">Every rendered file is also saved to <code>data/outputs</code> (or S3) and listed in History, unless <code>SAVE_API_OUTPUTS=0</code>. Files link to the original post in their metadata; custom posts are labelled as such.</p>
      </section>
      <section className="flex flex-col gap-6">
        <h2 className="text-lg font-semibold">Endpoints</h2>
        {Object.entries(spec.paths).map(([path, ops]) =>
          Object.entries(ops as Record<string, Op>).map(([method, op]) => (
            <div key={path + method} className="flex flex-col gap-2 border-b pb-6 last:border-b-0">
              <h3 className="font-mono text-sm">
                <span className="mr-2 rounded bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground uppercase">{method}</span>
                {path}
              </h3>
              <p className="text-sm">{op.summary}</p>
              {op.parameters ? (
                <ul className="text-xs text-muted-foreground">
                  {op.parameters.map((p) => (
                    <li key={p.name}>
                      <code>{p.name}</code> ({p.in}){p.description ? ` — ${p.description}` : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
              {CURL[op.operationId] ? <Code>{CURL[op.operationId]}</Code> : null}
            </div>
          )),
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">MCP server</h2>
        <p className="text-sm">
          Tools: <code>render_post</code>, <code>render_thread</code>, <code>post_to_video</code>, <code>translate_post</code>, <code>write_caption</code>. They call this app&apos;s API, so set <code>POSTFRAME_URL</code> and <code>POSTFRAME_API_KEY</code>. Files are saved to <code>POSTFRAME_OUTPUT_DIR</code> (default <code>./postframe-output</code>). Until the package is published, replace <code>npx -y postframe-mcp</code> with <code>node /path/to/postframe/packages/mcp/dist/cli.js</code> after <code>npm run mcp:build</code>.
        </p>
        <p className="text-sm font-medium">Claude Desktop / Cursor (claude_desktop_config.json, .cursor/mcp.json)</p>
        <Code>{MCP_DESKTOP}</Code>
        <p className="text-sm font-medium">Claude Code</p>
        <Code>{MCP_CODE}</Code>
        <p className="text-sm font-medium">Streamable HTTP</p>
        <Code>{`POSTFRAME_API_KEY=pf_… npx postframe-mcp --http 3333   # → http://127.0.0.1:3333/mcp`}</Code>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">No-code automation</h2>
        <p className="text-sm">
          n8n, Make and Zapier can call the API with an HTTP request step. See <code>docs/integrations.md</code> and the importable n8n workflow in <code>examples/n8n-postframe-workflow.json</code>.
        </p>
      </section>
    </div>
  );
}
