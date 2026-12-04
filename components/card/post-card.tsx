/**
 * The PostFrame card. Pure, satori-compatible React (inline styles, flexbox only).
 * The same component renders on the server (satori → resvg) and in the browser
 * (satori → SVG preview / resvg-wasm export), so preview and export match.
 *
 * Every <div> with more than one child must set display: flex (or block for inline text).
 */
import type { CSSProperties, ReactNode } from "react";
import type { Post, PostEntity, PostMedia, VerifiedType } from "@/lib/post/types";
import { canvasSize, themeColors, type StyleOptions } from "@/lib/render/options";
import { formatCount, formatTimestamp, isRtl } from "@/lib/render/format";

export interface CardProps {
  post: Post;
  style: StyleOptions;
  /** Overrides used by carousels: "2 / 7" badge, hidden metrics, etc. */
  slide?: { index: number; total: number };
  /** Extra posts rendered below the first one (thread "tall image" / multi-post slides). */
  extraPosts?: Post[];
  /** Fixed canvas height used by the auto-fit pass (0 = fit content). */
  heightOverride?: number;
  /** Optional title/summary slides. */
  titleSlide?: { title: string; subtitle?: string };
  /**
   * Typewriter frames: only the first N code points of the main post's text are
   * visible; the rest is laid out but transparent, so the card never jumps.
   */
  reveal?: number;
}

type Colors = ReturnType<typeof themeColors>;

const FONT = "Inter latin";

function px(n: number, s: StyleOptions) {
  return Math.round(n * s.fontScale * 100) / 100;
}

/* ---------- icons (paths adapted from Lucide, ISC license) ---------- */

function Icon({ name, size, color }: { name: "reply" | "repost" | "like" | "views" | "bookmark" | "play"; size: number; color: string }) {
  const common = { fill: "none", stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      {name === "reply" && <path {...common} d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />}
      {name === "repost" && (
        <>
          <path {...common} d="m2 9 3-3 3 3" />
          <path {...common} d="M13 18H7a2 2 0 0 1-2-2V6" />
          <path {...common} d="m22 15-3 3-3-3" />
          <path {...common} d="M11 6h6a2 2 0 0 1 2 2v10" />
        </>
      )}
      {name === "like" && (
        <path {...common} d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      )}
      {name === "views" && (
        <>
          <path {...common} d="M18 20V10" />
          <path {...common} d="M12 20V4" />
          <path {...common} d="M6 20v-6" />
        </>
      )}
      {name === "bookmark" && <path {...common} d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />}
      {name === "play" && <path fill={color} d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />}
    </svg>
  );
}

/** Original badge design: a rounded square tilted 45° with a check mark. */
function Badge({ type, size }: { type: VerifiedType; size: number }) {
  if (type === "none") return null;
  const fill = type === "business" ? "#D9A520" : type === "government" ? "#7B8794" : "#2F7BF5";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <rect x="4.5" y="4.5" width="15" height="15" rx="4" fill={fill} transform="rotate(45 12 12)" />
      <circle cx="12" cy="12" r="7.6" fill={fill} />
      <path d="m8.2 12.3 2.6 2.6 5-5.4" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- text ---------- */

export function textSegments(text: string, entities: PostEntity[]): { text: string; entity?: PostEntity }[] {
  const cps = Array.from(text);
  const out: { text: string; entity?: PostEntity }[] = [];
  let pos = 0;
  for (const e of [...entities].sort((a, b) => a.start - b.start)) {
    if (e.start < pos) continue;
    if (e.start > pos) out.push({ text: cps.slice(pos, e.start).join("") });
    out.push({ text: cps.slice(e.start, e.end).join(""), entity: e });
    pos = e.end;
  }
  if (pos < cps.length) out.push({ text: cps.slice(pos).join("") });
  return out;
}

/** Splits segments at a code-point index; everything after it is marked hidden. */
export function revealSegments(segs: { text: string; entity?: PostEntity }[], reveal?: number): { text: string; entity?: PostEntity; hidden?: boolean }[] {
  if (reveal == null) return segs;
  const out: { text: string; entity?: PostEntity; hidden?: boolean }[] = [];
  let pos = 0;
  for (const seg of segs) {
    const cps = Array.from(seg.text);
    const cut = Math.max(0, Math.min(cps.length, reveal - pos));
    if (cut > 0) out.push({ ...seg, text: cps.slice(0, cut).join("") });
    if (cut < cps.length) out.push({ ...seg, text: cps.slice(cut).join(""), hidden: true });
    pos += cps.length;
  }
  return out;
}

function RichText({ post, size, color, accent, align, lineHeight = 1.4, weight = 400 }: {
  post: Pick<Post, "text" | "entities"> & { reveal?: number };
  size: number;
  color: string;
  accent: string;
  align: StyleOptions["align"];
  lineHeight?: number;
  weight?: number;
}) {
  const rtl = isRtl(post.text);
  const segs = revealSegments(textSegments(post.text, post.entities), post.reveal);
  return (
    <div
      style={{
        display: "block",
        fontSize: size,
        lineHeight,
        color,
        fontWeight: weight,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        textAlign: rtl && align === "left" ? "right" : align,
        direction: rtl ? "rtl" : "ltr",
      }}
    >
      {segs.map((s, i) => (s.hidden ? <span key={i} style={{ color: "transparent" }}>{s.text}</span> : s.entity ? <span key={i} style={{ color: accent }}>{s.text}</span> : s.text))}
    </div>
  );
}

/* ---------- media ---------- */

function MediaTile({ m, w, h, colors }: { m: PostMedia; w: number; h: number; colors: Colors }) {
  return (
    <div style={{ display: "flex", position: "relative", width: w, height: h, backgroundColor: colors.subtle }}>
      {m.url ? <img alt="" src={m.url} width={w} height={h} style={{ objectFit: "cover", width: w, height: h }} /> : null}
      {m.type !== "photo" ? (
        <div style={{ position: "absolute", display: "flex", left: 0, top: 0, width: w, height: h, alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(0,0,0,0.55)" }}>
            <Icon name="play" size={34} color="#FFFFFF" />
          </div>
        </div>
      ) : null}
      {m.type === "gif" ? (
        <div style={{ position: "absolute", display: "flex", left: 10, bottom: 10, padding: "2px 6px", borderRadius: 4, backgroundColor: "rgba(0,0,0,0.7)", color: "#fff", fontSize: 13, fontWeight: 700 }}>GIF</div>
      ) : null}
    </div>
  );
}

function MediaGrid({ media, width, radius, colors }: { media: PostMedia[]; width: number; radius: number; colors: Colors }) {
  const items = media.slice(0, 4);
  if (items.length === 0) return null;
  const gap = 4;
  const one = items[0];
  const box: CSSProperties = { display: "flex", overflow: "hidden", borderRadius: radius, border: `1px solid ${colors.border}`, width, position: "relative", boxSizing: "border-box" };
  if (items.length === 1) {
    const ratio = Math.min(Math.max(one.height / one.width, 0.5), 1.25);
    const h = Math.round(width * ratio);
    return <div style={box}><MediaTile colors={colors} m={one} w={width} h={h} /></div>;
  }
  const h = Math.round((width * 9) / 16);
  const half = (width - gap) / 2;
  const halfH = (h - gap) / 2;
  if (items.length === 2)
    return (
      <div style={{ ...box, gap }}>
        <MediaTile colors={colors} m={items[0]} w={half} h={h} />
        <MediaTile colors={colors} m={items[1]} w={half} h={h} />
      </div>
    );
  if (items.length === 3)
    return (
      <div style={{ ...box, gap }}>
        <MediaTile colors={colors} m={items[0]} w={half} h={h} />
        <div style={{ display: "flex", flexDirection: "column", gap }}>
          <MediaTile colors={colors} m={items[1]} w={half} h={halfH} />
          <MediaTile colors={colors} m={items[2]} w={half} h={halfH} />
        </div>
      </div>
    );
  return (
    <div style={{ ...box, flexDirection: "column", gap }}>
      <div style={{ display: "flex", gap }}>
        <MediaTile colors={colors} m={items[0]} w={half} h={halfH} />
        <MediaTile colors={colors} m={items[1]} w={half} h={halfH} />
      </div>
      <div style={{ display: "flex", gap }}>
        <MediaTile colors={colors} m={items[2]} w={half} h={halfH} />
        <MediaTile colors={colors} m={items[3]} w={half} h={halfH} />
      </div>
    </div>
  );
}

/* ---------- pieces ---------- */

function Avatar({ url, size, colors, square }: { url?: string; size: number; colors: Colors; square?: boolean }) {
  const r = square ? size * 0.22 : size / 2;
  return url ? (
    <img alt="" src={url} width={size} height={size} style={{ width: size, height: size, borderRadius: r, objectFit: "cover" }} />
  ) : (
    <div style={{ display: "flex", width: size, height: size, borderRadius: r, backgroundColor: colors.border }} />
  );
}

function AuthorLine({ post, s, colors, avatarSize, nameSize, stacked = true }: { post: Post; s: StyleOptions; colors: Colors; avatarSize: number; nameSize: number; stacked?: boolean }) {
  const a = post.author;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: px(12, s) }}>
      {s.show.avatar ? <Avatar url={a.avatarUrl} size={avatarSize} colors={colors} /> : null}
      <div style={{ display: "flex", flexDirection: stacked ? "column" : "row", gap: stacked ? 1 : 6, alignItems: stacked ? "flex-start" : "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ fontSize: nameSize, fontWeight: 700, color: colors.text }}>{a.name}</span>
          {s.show.verified ? <Badge type={a.verified} size={nameSize * 1.1} /> : null}
        </div>
        <span style={{ fontSize: nameSize * 0.92, color: colors.muted }}>@{a.handle}</span>
      </div>
    </div>
  );
}

function Metrics({ post, s, colors, size }: { post: Post; s: StyleOptions; colors: Colors; size: number }) {
  const m = post.metrics;
  type MetricIcon = "reply" | "repost" | "like" | "views" | "bookmark";
  const all: { icon: MetricIcon; v?: number; on: boolean }[] = [
    { icon: "reply", v: m.replies, on: s.show.replies },
    { icon: "repost", v: m.reposts, on: s.show.reposts },
    { icon: "like", v: m.likes, on: s.show.likes },
    { icon: "views", v: m.views, on: s.show.views },
    { icon: "bookmark", v: m.bookmarks, on: s.show.bookmarks },
  ];
  const items = all.filter((i) => i.on && typeof i.v === "number");
  if (items.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: px(28, s), alignItems: "center", flexWrap: "wrap" }}>
      {items.map((i) => (
        <div key={i.icon} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Icon name={i.icon} size={size * 1.15} color={colors.muted} />
          <span style={{ fontSize: size, color: colors.muted, fontWeight: 600 }}>{formatCount(i.v ?? 0, s.locale)}</span>
        </div>
      ))}
    </div>
  );
}

function QuotedBox({ post, s, colors, width }: { post: Post; s: StyleOptions; colors: Colors; width: number }) {
  const pad = px(14, s);
  const inner = width - pad * 2 - 2;
  const thumb = s.show.media ? post.media[0] : undefined;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: px(8, s), border: `1px solid ${colors.border}`, borderRadius: px(16, s), padding: pad, width, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {s.show.avatar ? <Avatar url={post.author.avatarUrl} size={px(22, s)} colors={colors} /> : null}
        <span style={{ fontSize: px(15, s), fontWeight: 700, color: colors.text }}>{post.author.name}</span>
        {s.show.verified ? <Badge type={post.author.verified} size={px(16, s)} /> : null}
        <span style={{ fontSize: px(15, s), color: colors.muted }}>@{post.author.handle}</span>
      </div>
      <RichText post={post} size={px(16, s)} color={colors.text} accent={colors.accent} align={s.align} />
      {thumb ? <MediaGrid media={[thumb]} width={inner} radius={px(12, s)} colors={colors} /> : null}
    </div>
  );
}

function LinkCardBox({ post, s, colors, width }: { post: Post; s: StyleOptions; colors: Colors; width: number }) {
  const c = post.card;
  if (!c) return null;
  if (c.size === "large" && c.imageUrl) {
    const h = Math.round(width / 1.91);
    return (
      <div style={{ display: "flex", flexDirection: "column", border: `1px solid ${colors.border}`, borderRadius: px(16, s), overflow: "hidden", width }}>
        <img alt="" src={c.imageUrl} width={width} height={h} style={{ objectFit: "cover", width, height: h }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: px(12, s) }}>
          {c.domain ? <span style={{ fontSize: px(14, s), color: colors.muted }}>{c.domain}</span> : null}
          <span style={{ fontSize: px(16, s), color: colors.text, fontWeight: 600 }}>{c.title}</span>
        </div>
      </div>
    );
  }
  const t = px(96, s);
  return (
    <div style={{ display: "flex", border: `1px solid ${colors.border}`, borderRadius: px(16, s), overflow: "hidden", width }}>
      {c.imageUrl ? <img alt="" src={c.imageUrl} width={t} height={t} style={{ objectFit: "cover", width: t, height: t }} /> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: px(12, s), justifyContent: "center", flex: 1 }}>
        {c.domain ? <span style={{ fontSize: px(14, s), color: colors.muted }}>{c.domain}</span> : null}
        <span style={{ fontSize: px(15, s), color: colors.text, fontWeight: 600 }}>{c.title}</span>
        {c.description ? <span style={{ fontSize: px(14, s), color: colors.muted }}>{c.description.slice(0, 120)}</span> : null}
      </div>
    </div>
  );
}

function Extras({ post, s, colors, inner }: { post: Post; s: StyleOptions; colors: Colors; inner: number }) {
  const nodes: ReactNode[] = [];
  if (s.show.translatedLabel && post.translatedFrom)
    nodes.push(<span key="tr" style={{ fontSize: px(14, s), color: colors.muted }}>Translated from {post.translatedFrom}</span>);
  if (s.show.media && post.media.length) nodes.push(<MediaGrid key="m" media={post.media} width={inner} radius={px(16, s)} colors={colors} />);
  if (s.show.quoted && post.quoted) nodes.push(<QuotedBox key="q" post={post.quoted} s={s} colors={colors} width={inner} />);
  if (s.show.card && post.card && post.media.length === 0) nodes.push(<LinkCardBox key="c" post={post} s={s} colors={colors} width={inner} />);
  return <>{nodes}</>;
}

/* ---------- layouts ---------- */

function ClassicBody({ post, s, colors, inner, compact }: { post: Post; s: StyleOptions; colors: Colors; inner: number; compact?: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: px(14, s), width: inner }}>
      <AuthorLine post={post} s={s} colors={colors} avatarSize={px(52, s)} nameSize={px(17, s)} />
      {s.show.replyContext && post.replyTo?.handle ? (
        <div style={{ display: "flex", fontSize: px(15, s), color: colors.muted }}>
          Replying to <span style={{ color: colors.accent, marginLeft: 4 }}>@{post.replyTo.handle}</span>
        </div>
      ) : null}
      <RichText post={post} size={px(21, s)} color={colors.text} accent={colors.accent} align={s.align} />
      <Extras post={post} s={s} colors={colors} inner={inner} />
      {!compact && s.show.timestamp ? (
        <span style={{ fontSize: px(15, s), color: colors.muted }}>{formatTimestamp(post.createdAt, s.timeZone, s.locale)}</span>
      ) : null}
      {!compact && hasMetrics(post, s) ? <div style={{ display: "flex", height: 1, width: inner, backgroundColor: colors.border }} /> : null}
      {!compact ? <Metrics post={post} s={s} colors={colors} size={px(15, s)} /> : null}
    </div>
  );
}

function hasMetrics(post: Post, s: StyleOptions) {
  const m = post.metrics;
  return (
    (s.show.replies && m.replies != null) ||
    (s.show.reposts && m.reposts != null) ||
    (s.show.likes && m.likes != null) ||
    (s.show.views && m.views != null) ||
    (s.show.bookmarks && m.bookmarks != null)
  );
}

function MinimalBody({ post, s, colors, inner }: { post: Post; s: StyleOptions; colors: Colors; inner: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: px(22, s), width: inner }}>
      <RichText post={post} size={px(24, s)} color={colors.text} accent={colors.accent} align={s.align} lineHeight={1.45} />
      <div style={{ display: "flex", justifyContent: s.align === "center" ? "center" : s.align === "right" ? "flex-end" : "flex-start" }}>
        <AuthorLine post={post} s={s} colors={colors} avatarSize={px(36, s)} nameSize={px(15, s)} />
      </div>
    </div>
  );
}

function QuoteBody({ post, s, colors, inner }: { post: Post; s: StyleOptions; colors: Colors; inner: number }) {
  const justify = s.align === "center" ? "center" : s.align === "right" ? "flex-end" : "flex-start";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: px(18, s), width: inner, alignItems: justify }}>
      <span style={{ fontSize: px(96, s), lineHeight: 0.8, height: px(56, s), color: colors.accent, fontWeight: 700 }}>“</span>
      <RichText post={post} size={px(36, s)} color={colors.text} accent={colors.accent} align={s.align} lineHeight={1.3} weight={600} />
      <div style={{ display: "flex", alignItems: "center", gap: px(10, s), marginTop: px(8, s) }}>
        <span style={{ fontSize: px(18, s), color: colors.muted }}>—</span>
        <AuthorLine post={post} s={s} colors={colors} avatarSize={px(40, s)} nameSize={px(17, s)} />
      </div>
    </div>
  );
}

function BubbleBody({ post, s, colors, inner }: { post: Post; s: StyleOptions; colors: Colors; inner: number }) {
  const av = px(44, s);
  const bubbleW = inner - (s.show.avatar ? av + px(12, s) : 0);
  const pad = px(16, s);
  return (
    <div style={{ display: "flex", gap: px(12, s), width: inner, alignItems: "flex-end" }}>
      {s.show.avatar ? <Avatar url={post.author.avatarUrl} size={av} colors={colors} /> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: px(8, s), width: bubbleW, padding: pad, boxSizing: "border-box", backgroundColor: colors.subtle, borderRadius: `${px(22, s)}px ${px(22, s)}px ${px(22, s)}px ${px(6, s)}px` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ fontSize: px(15, s), fontWeight: 700, color: colors.text }}>{post.author.name}</span>
          {s.show.verified ? <Badge type={post.author.verified} size={px(16, s)} /> : null}
          <span style={{ fontSize: px(14, s), color: colors.muted }}>@{post.author.handle}</span>
        </div>
        <RichText post={post} size={px(19, s)} color={colors.text} accent={colors.accent} align={s.align} />
        <Extras post={post} s={s} colors={colors} inner={bubbleW - pad * 2} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <Metrics post={post} s={s} colors={colors} size={px(13, s)} />
          {s.show.timestamp ? <span style={{ fontSize: px(13, s), color: colors.muted }}>{formatTimestamp(post.createdAt, s.timeZone, s.locale, true)}</span> : null}
        </div>
      </div>
    </div>
  );
}

function Body({ post, s, colors, inner, compact }: { post: Post; s: StyleOptions; colors: Colors; inner: number; compact?: boolean }) {
  switch (s.layout) {
    case "minimal":
      return <MinimalBody post={post} s={s} colors={colors} inner={inner} />;
    case "quote":
      return <QuoteBody post={post} s={s} colors={colors} inner={inner} />;
    case "bubble":
      return <BubbleBody post={post} s={s} colors={colors} inner={inner} />;
    default:
      return <ClassicBody post={post} s={s} colors={colors} inner={inner} compact={compact} />;
  }
}

/* ---------- frame ---------- */

export function backgroundStyle(s: StyleOptions): CSSProperties {
  const b = s.background;
  if (b.type === "none") return {};
  if (b.type === "solid") return { backgroundColor: b.color };
  if (b.type === "gradient") {
    const n = b.gradient.stops.length;
    const stops = b.gradient.stops.map((c, i) => `${c} ${Math.round((i / (n - 1)) * 100)}%`).join(", ");
    return { backgroundImage: `linear-gradient(${b.gradient.angle}deg, ${stops})` };
  }
  return { backgroundColor: b.color };
}

const SHADOWS = {
  none: undefined,
  soft: "0 10px 30px rgba(15, 23, 42, 0.18)",
  strong: "0 24px 60px rgba(15, 23, 42, 0.38)",
} as const;

export function PostCard({ post, style: s, slide, extraPosts, heightOverride, titleSlide, reveal }: CardProps) {
  const colors = themeColors(s);
  const size = canvasSize(s);
  const width = size.width;
  const height = heightOverride ?? size.height;
  const cardW = Math.min(s.cardWidth, width - s.padding * 2);
  const inner = cardW - s.cardPadding * 2;
  const fixed = height > 0;
  const corner = s.branding.logoPosition;
  const logo = s.branding.logoUrl;
  const posts = [reveal != null ? { ...post, reveal } : post, ...(extraPosts ?? [])];

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        width,
        height: fixed ? height : undefined,
        padding: s.padding,
        boxSizing: "border-box",
        fontFamily: FONT,
        ...backgroundStyle(s),
      }}
    >
      {s.background.type === "image" && s.background.imageUrl ? (
        <img alt="" src={s.background.imageUrl} width={width} height={fixed ? height : 2000} style={{ position: "absolute", left: 0, top: 0, width, height: fixed ? height : "100%", objectFit: "cover" }} />
      ) : null}
      {s.background.type === "image" && s.background.overlay > 0 ? (
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width, height: fixed ? height : "100%", backgroundColor: `rgba(0,0,0,${s.background.overlay})` }} />
      ) : null}

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: px(24, s),
          width: cardW,
          padding: s.cardPadding,
          boxSizing: "border-box",
          backgroundColor: s.layout === "bubble" ? "transparent" : colors.card,
          borderRadius: s.radius,
          boxShadow: s.layout === "bubble" ? undefined : SHADOWS[s.shadow],
          position: "relative",
        }}
      >
        {titleSlide ? (
          <div style={{ display: "flex", flexDirection: "column", gap: px(16, s), width: inner }}>
            <div style={{ display: "block", fontSize: px(44, s), fontWeight: 700, lineHeight: 1.15, color: colors.text, textAlign: s.align }}>{titleSlide.title}</div>
            {titleSlide.subtitle ? <div style={{ display: "block", fontSize: px(22, s), lineHeight: 1.4, color: colors.muted, textAlign: s.align }}>{titleSlide.subtitle}</div> : null}
            <AuthorLine post={post} s={s} colors={colors} avatarSize={px(44, s)} nameSize={px(16, s)} />
          </div>
        ) : (
          posts.map((p, i) => (
            <div key={p.id + i} style={{ display: "flex", flexDirection: "column", gap: px(24, s) }}>
              {i > 0 ? <div style={{ display: "flex", height: 1, width: inner, backgroundColor: colors.border }} /> : null}
              <Body post={p} s={s} colors={colors} inner={inner} compact={posts.length > 1 && i < posts.length - 1} />
            </div>
          ))
        )}
        {slide ? (
          <div style={{ display: "flex", position: "absolute", top: px(14, s), right: px(16, s), padding: `${px(3, s)}px ${px(10, s)}px`, borderRadius: 999, backgroundColor: colors.subtle, color: colors.muted, fontSize: px(13, s), fontWeight: 600 }}>
            {`${slide.index} of ${slide.total}`}
          </div>
        ) : null}
      </div>

      {s.branding.footerText ? (
        <div style={{ display: "flex", marginTop: px(20, s), fontSize: px(18, s), fontWeight: 600, color: footerColor(s) }}>{s.branding.footerText}</div>
      ) : null}

      {logo ? (
        <img alt=""
          src={logo}
          height={s.branding.logoSize}
          style={{
            position: "absolute",
            height: s.branding.logoSize,
            opacity: s.branding.logoOpacity,
            ...(corner.startsWith("top") ? { top: Math.max(12, s.padding / 3) } : { bottom: Math.max(12, s.padding / 3) }),
            ...(corner.endsWith("left") ? { left: Math.max(12, s.padding / 3) } : { right: Math.max(12, s.padding / 3) }),
          }}
        />
      ) : null}

      {s.branding.watermark ? (
        <div style={{ display: "flex", position: "absolute", bottom: 10, right: 14, fontSize: 13, color: footerColor(s), opacity: 0.8 }}>Made with PostFrame</div>
      ) : null}
    </div>
  );
}

function footerColor(s: StyleOptions): string {
  if (s.background.type === "none") return themeColors(s).muted;
  if (s.background.type === "image") return "#FFFFFF";
  const c = s.background.type === "solid" ? s.background.color : s.background.gradient.stops[0];
  return luminance(c) > 0.55 ? "#1F2933" : "#FFFFFF";
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Background only (video backdrops). */
export function BackgroundFrame({ style: s, width, height }: { style: StyleOptions; width: number; height: number }) {
  return (
    <div style={{ display: "flex", position: "relative", width, height, ...backgroundStyle(s) }}>
      {s.background.type === "image" && s.background.imageUrl ? <img alt="" src={s.background.imageUrl} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, width, height, objectFit: "cover" }} /> : null}
      {s.background.type === "image" && s.background.overlay > 0 ? <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width, height, backgroundColor: `rgba(0,0,0,${s.background.overlay})` }} /> : null}
    </div>
  );
}

/** A subtitle line on a transparent full frame, placed in the lower part of the video. */
export function CaptionFrame({ text, width, height, bottom }: { text: string; width: number; height: number; bottom: number }) {
  const rtl = isRtl(text);
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", width, height, paddingBottom: bottom, boxSizing: "border-box", fontFamily: FONT }}>
      {text ? (
        <div
          style={{
            display: "block",
            maxWidth: width * 0.86,
            padding: "14px 26px",
            borderRadius: 18,
            backgroundColor: "rgba(10,12,20,0.78)",
            color: "#ffffff",
            fontSize: Math.round(width / 22),
            fontWeight: 600,
            lineHeight: 1.3,
            textAlign: "center",
            whiteSpace: "pre-wrap",
            direction: rtl ? "rtl" : "ltr",
          }}
        >
          {text}
        </div>
      ) : null}
    </div>
  );
}
