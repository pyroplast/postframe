import { generateText } from "ai";
import { AiError, type ModelConnector } from "./types";
import { createModel } from "./providers";
import { humanizeError } from "./errors";
import { parseSubtitles, type Cue } from "@/lib/video/srt";

const DEFAULT_STT: Partial<Record<ModelConnector["provider"], string>> = { openai: "whisper-1", groq: "whisper-large-v3-turbo" };
const BASE: Partial<Record<ModelConnector["provider"], string>> = { openai: "https://api.openai.com/v1", groq: "https://api.groq.com/openai/v1" };

/** Which connectors can turn audio into timed subtitles. */
export function transcriptionSupport(c: Pick<ModelConnector, "provider" | "transcriptionModel">): "whisper" | "gemini" | null {
  if (c.provider === "openai" || c.provider === "groq") return "whisper";
  if (c.provider === "openai-compatible") return c.transcriptionModel ? "whisper" : null;
  if (c.provider === "google") return "gemini";
  return null;
}

export const NO_TRANSCRIPTION = "This connector can't transcribe audio. Pick an OpenAI, Groq or Gemini connector (or a local Whisper server with a transcription model) in Settings, or upload an .srt file.";

interface WhisperSegment {
  start: number;
  end: number;
  text: string;
}

/** Transcribes speech into subtitle cues using the user's connector. */
export async function transcribe(c: ModelConnector, audio: Uint8Array, o: { fetchImpl?: typeof fetch; signal?: AbortSignal; browser?: boolean; mediaType?: string } = {}): Promise<Cue[]> {
  const kind = transcriptionSupport(c);
  if (!kind) throw new AiError(NO_TRANSCRIPTION, "config");
  const mediaType = o.mediaType ?? "audio/mpeg";
  try {
    if (kind === "gemini") {
      const r = await generateText({
        model: createModel(c, { browser: o.browser, fetchImpl: o.fetchImpl }),
        abortSignal: o.signal,
        maxRetries: 2,
        messages: [
          {
            role: "user",
            content: [
              { type: "file", data: audio, mediaType },
              { type: "text", text: "Transcribe the speech in this audio. Reply with SubRip (.srt) subtitles only: numbered cues, timestamps like 00:00:01,250 --> 00:00:03,000, at most two short lines per cue. No commentary, no code fences. If there is no speech, reply with nothing." },
            ],
          },
        ],
      });
      return parseSubtitles(r.text.replace(/```[a-z]*\n?/g, ""));
    }
    const base = (c.baseUrl || BASE[c.provider] || "").replace(/\/$/, "");
    const form = new FormData();
    form.append("file", new Blob([audio as BlobPart], { type: mediaType }), "audio.mp3");
    form.append("model", c.transcriptionModel || DEFAULT_STT[c.provider] || "whisper-1");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "segment");
    const res = await (o.fetchImpl ?? fetch)(`${base}/audio/transcriptions`, {
      method: "POST",
      headers: { ...(c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}), ...(c.headers ?? {}) },
      body: form,
      signal: o.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AiError(res.status === 401 || res.status === 403 ? "Invalid API key for transcription." : res.status === 404 ? "Transcription model or endpoint not found." : `Transcription failed (HTTP ${res.status}): ${body.slice(0, 200)}`, res.status === 401 || res.status === 403 ? "auth" : "server");
    }
    const j = (await res.json()) as { segments?: WhisperSegment[]; text?: string; duration?: number };
    if (j.segments?.length) return j.segments.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() })).filter((s) => s.text);
    if (j.text?.trim()) return [{ start: 0, end: j.duration ?? 5, text: j.text.trim() }];
    return [];
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw humanizeError(e, c);
  }
}
