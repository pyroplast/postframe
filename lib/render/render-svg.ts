import satori, { type Font } from "satori";
import { createElement } from "react";
import type { Post } from "@/lib/post/types";
import { BackgroundFrame, CaptionFrame, PostCard, type CardProps } from "@/components/card/post-card";
import { canvasSize, type StyleOptions } from "./options";

export interface RenderEnv {
  fonts: () => Promise<Font[]>;
  loadAdditionalAsset: (code: string, segment: string) => Promise<string | Font[]>;
  /** Turns an image URL into a data: URI the renderer can embed, or undefined to drop it. */
  resolveImage: (url: string) => Promise<string | undefined>;
}

export interface SvgResult {
  svg: string;
  width: number;
  height: number;
}

export type RenderExtras = Omit<CardProps, "post" | "style" | "heightOverride">;

async function inlinePost(p: Post, resolve: (u?: string) => Promise<string | undefined>): Promise<Post> {
  const [avatarUrl, media, quoted, cardImg] = await Promise.all([
    resolve(p.author.avatarUrl),
    Promise.all(p.media.map(async (m) => ({ ...m, url: (await resolve(m.url)) ?? "" }))),
    p.quoted ? inlinePost(p.quoted, resolve) : Promise.resolve(undefined),
    resolve(p.card?.imageUrl),
  ]);
  return {
    ...p,
    author: { ...p.author, avatarUrl },
    media,
    quoted,
    card: p.card ? { ...p.card, imageUrl: cardImg } : undefined,
  };
}

/** Replaces every remote image (avatars, media, card, background, logo) with a data URI. */
export async function inlineImages(post: Post, style: StyleOptions, env: RenderEnv, extras: RenderExtras = {}) {
  const cache = new Map<string, Promise<string | undefined>>();
  const resolve = (u?: string) => {
    if (!u) return Promise.resolve(undefined);
    if (u.startsWith("data:")) return Promise.resolve(u);
    let p = cache.get(u);
    if (!p) {
      p = env.resolveImage(u).catch(() => undefined);
      cache.set(u, p);
    }
    return p;
  };
  const [p, extra, bg, logo] = await Promise.all([
    inlinePost(post, resolve),
    Promise.all((extras.extraPosts ?? []).map((x) => inlinePost(x, resolve))),
    resolve(style.background.type === "image" ? style.background.imageUrl : undefined),
    resolve(style.branding.logoUrl),
  ]);
  const s: StyleOptions = {
    ...style,
    background: { ...style.background, imageUrl: bg },
    branding: { ...style.branding, logoUrl: logo },
  };
  return { post: p, style: s, extras: { ...extras, extraPosts: extras.extraPosts ? extra : undefined } };
}

/** On fixed canvases the card grows with the canvas (up to 1.8×) so text stays legible. */
export function scaleForCanvas(s: StyleOptions, canvasWidth: number): StyleOptions {
  const k = Math.min(1.8, Math.max(1, (canvasWidth - s.padding * 2) / s.cardWidth));
  if (k === 1) return s;
  const r = (n: number) => Math.round(n * k);
  return { ...s, cardWidth: r(s.cardWidth), cardPadding: r(s.cardPadding), radius: r(s.radius), fontScale: s.fontScale * k };
}

function svgHeight(svg: string): number {
  const m = svg.match(/^<svg[^>]*\sheight="([\d.]+)"/);
  return m ? Math.ceil(Number(m[1])) : 0;
}

/**
 * Renders the card to SVG. For fixed output sizes the font scale is reduced until
 * the content fits ("fit to slide"), so long posts never get cut off.
 */
export async function renderSvg(post: Post, style: StyleOptions, env: RenderEnv, extras: RenderExtras = {}): Promise<SvgResult> {
  const inl = await inlineImages(post, style, env, extras);
  const fonts = await env.fonts();
  const opts = { fonts, loadAdditionalAsset: env.loadAdditionalAsset };
  const { width, height } = canvasSize(inl.style);
  const draw = (s: StyleOptions, h: number) =>
    satori(createElement(PostCard, { post: inl.post, style: s, ...inl.extras, heightOverride: h }), h > 0 ? { ...opts, width, height: h } : { ...opts, width });

  if (height === 0) {
    const svg = await draw(inl.style, 0);
    return { svg, width, height: svgHeight(svg) };
  }
  let s = scaleForCanvas(inl.style, width);
  for (let i = 0; i < 6; i++) {
    const natural = svgHeight(await draw(s, 0));
    if (natural <= height) break;
    const factor = Math.max(0.5, Math.sqrt(height / natural) * 0.98);
    s = { ...s, fontScale: Math.max(0.35, s.fontScale * factor) };
  }
  return { svg: await draw(s, height), width, height };
}

/** Renders only the style's background at a given size (video backdrops). */
export async function renderBackgroundSvg(style: StyleOptions, width: number, height: number, env: RenderEnv): Promise<SvgResult> {
  const bg = style.background.type === "image" && style.background.imageUrl ? await env.resolveImage(style.background.imageUrl).catch(() => undefined) : undefined;
  const s = { ...style, background: { ...style.background, imageUrl: bg } };
  const fonts = await env.fonts();
  const svg = await satori(createElement(BackgroundFrame, { style: s, width, height }), { fonts, width, height });
  return { svg, width, height };
}

/** Renders a subtitle line on a transparent frame (empty text gives an empty frame). */
export async function renderCaptionSvg(text: string, width: number, height: number, env: RenderEnv): Promise<SvgResult> {
  const fonts = await env.fonts();
  const svg = await satori(createElement(CaptionFrame, { text, width, height, bottom: Math.round(height * 0.12) }), { fonts, width, height, loadAdditionalAsset: env.loadAdditionalAsset });
  return { svg, width, height };
}
