import { z } from "zod";

export const VIDEO_SIZES = { "1080x1920": { width: 1080, height: 1920 }, "1080x1080": { width: 1080, height: 1080 } } as const;

export const videoOptionsSchema = z.object({
  size: z.enum(["1080x1920", "1080x1080"]).default("1080x1920"),
  /** Seconds, for a single post. */
  duration: z.number().min(5).max(30).default(8),
  animation: z.enum(["fade", "slide", "typewriter"]).default("fade"),
  background: z.enum(["zoom", "drift", "static"]).default("zoom"),
  fps: z.number().int().min(24).max(60).default(30),
  /** Include the post's own video (with its audio) when it has one. */
  includeVideo: z.boolean().default(true),
  keepVideoAudio: z.boolean().default(true),
  musicVolume: z.number().min(0).max(1).default(0.6),
  /** Thread slideshow: seconds per slide and transition. */
  slideSeconds: z.number().min(2).max(10).default(4),
  transition: z.enum(["fade", "slideleft", "none"]).default("fade"),
});
export type VideoOptions = z.infer<typeof videoOptionsSchema>;
export type VideoOptionsInput = z.input<typeof videoOptionsSchema>;

export const MAX_SLIDESHOW_SLIDES = 20;
