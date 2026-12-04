/** Minimal client for the PostFrame REST API (/api/v1). */
export interface ApiOptions {
  baseUrl: string;
  apiKey?: string;
  fetch?: typeof fetch;
}

export interface FileResult {
  data: Uint8Array;
  mime: string;
  filename: string;
  source?: string;
}

export class PostFrameApi {
  private readonly base: string;
  private readonly f: typeof fetch;
  constructor(private readonly o: ApiOptions) {
    this.base = o.baseUrl.replace(/\/$/, "");
    this.f = o.fetch ?? fetch;
  }

  private headers(json = true): Record<string, string> {
    return { ...(json ? { "content-type": "application/json" } : {}), ...(this.o.apiKey ? { authorization: `Bearer ${this.o.apiKey}` } : {}) };
  }

  private async fail(r: Response): Promise<never> {
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? `PostFrame API error (HTTP ${r.status}).`);
  }

  private async file(path: string, body: unknown): Promise<FileResult> {
    const r = await this.f(`${this.base}${path}`, { method: "POST", headers: this.headers(), body: JSON.stringify(body) });
    if (!r.ok) return this.fail(r);
    const cd = r.headers.get("content-disposition") ?? "";
    return {
      data: new Uint8Array(await r.arrayBuffer()),
      mime: r.headers.get("content-type") ?? "application/octet-stream",
      filename: /filename="([^"]+)"/.exec(cd)?.[1] ?? "postframe-output",
      source: r.headers.get("x-postframe-source") ?? undefined,
    };
  }

  renderPost(body: Record<string, unknown>): Promise<FileResult> {
    return this.file("/api/v1/render", body);
  }
  renderThread(body: Record<string, unknown>): Promise<FileResult> {
    return this.file("/api/v1/thread", body);
  }
  renderVideo(body: Record<string, unknown>): Promise<FileResult> {
    return this.file("/api/v1/video", body);
  }

  async getPost(ref: string): Promise<{ post: ApiPost; warnings: string[] }> {
    const r = await this.f(`${this.base}/api/v1/post/${encodeURIComponent(ref)}`, { headers: this.headers(false) });
    if (!r.ok) return this.fail(r);
    return (await r.json()) as { post: ApiPost; warnings: string[] };
  }

  async ai<T>(task: string, input: unknown, connectorId?: string): Promise<{ output: T; usage: { inputTokens?: number; outputTokens?: number }; costUsd?: number; connector: { id: string; model: string } }> {
    const r = await this.f(`${this.base}/api/v1/ai/${task}`, { method: "POST", headers: this.headers(), body: JSON.stringify({ input, ...(connectorId ? { connectorId } : {}) }) });
    if (!r.ok) return this.fail(r);
    return (await r.json()) as never;
  }
}

/** The fields of a PostFrame post the MCP tools use (the API returns more). */
export interface ApiPost {
  id: string;
  url: string;
  text: string;
  entities: unknown[];
  isCustom: boolean;
  author: { name: string; handle: string };
  [k: string]: unknown;
}
