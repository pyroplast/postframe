import type { Post } from "@/lib/post/types";

export interface ExportMeta {
  title: string;
  author: string;
  source: string;
  comment: string;
  custom: boolean;
}

export function exportMeta(post: Post): ExportMeta {
  return {
    title: `Post by ${post.author.name} (@${post.author.handle})`,
    author: `${post.author.name} (@${post.author.handle})`,
    source: post.isCustom ? "" : post.url,
    comment: post.isCustom
      ? "Custom post: content typed by the user, not a real screenshot. Rendered with PostFrame."
      : `Original post: ${post.url} — Rendered with PostFrame.`,
    custom: post.isCustom,
  };
}

/* ---- CRC32 for PNG chunks ---- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();

/** Latin-1 safe text for tEXt chunks (non-latin chars become "?"). Uses iTXt for UTF-8 values. */
function itxtChunk(keyword: string, value: string): Uint8Array {
  const kw = enc.encode(keyword);
  const val = enc.encode(value);
  // keyword \0 compressionFlag(0) compressionMethod(0) languageTag\0 translatedKeyword\0 text
  const data = new Uint8Array(kw.length + 5 + val.length);
  data.set(kw, 0);
  let o = kw.length;
  data[o++] = 0;
  data[o++] = 0;
  data[o++] = 0;
  data[o++] = 0;
  data[o++] = 0;
  data.set(val, o);
  const type = enc.encode("iTXt");
  const chunk = new Uint8Array(12 + data.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length);
  chunk.set(type, 4);
  chunk.set(data, 8);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(type, 0);
  crcInput.set(data, 4);
  dv.setUint32(8 + data.length, crc32(crcInput));
  return chunk;
}

/** Inserts iTXt chunks (Title, Author, Source, Comment) right after IHDR. */
export function addPngMetadata(png: Uint8Array, meta: ExportMeta): Uint8Array {
  const ihdrEnd = 8 + 4 + 4 + 13 + 4; // signature + len + type + data + crc
  const chunks = [
    itxtChunk("Title", meta.title),
    itxtChunk("Author", meta.author),
    ...(meta.source ? [itxtChunk("Source", meta.source)] : []),
    itxtChunk("Comment", meta.comment),
    itxtChunk("Software", "PostFrame"),
  ];
  const extra = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(png.length + extra);
  out.set(png.subarray(0, ihdrEnd), 0);
  let o = ihdrEnd;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  out.set(png.subarray(ihdrEnd), o);
  return out;
}

/** Reads back iTXt/tEXt chunks (used by tests). */
export function readPngText(png: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const dec = new TextDecoder();
  let o = 8;
  while (o + 8 <= png.length) {
    const len = dv.getUint32(o);
    const type = dec.decode(png.subarray(o + 4, o + 8));
    const data = png.subarray(o + 8, o + 8 + len);
    if (type === "iTXt" || type === "tEXt") {
      const z = data.indexOf(0);
      const key = dec.decode(data.subarray(0, z));
      if (type === "tEXt") out[key] = dec.decode(data.subarray(z + 1));
      else {
        let p = z + 3;
        p = data.indexOf(0, p) + 1; // language tag
        p = data.indexOf(0, p) + 1; // translated keyword
        out[key] = dec.decode(data.subarray(p));
      }
    }
    if (type === "IEND") break;
    o += 12 + len;
  }
  return out;
}

/** Adds a JPEG COM segment right after SOI. */
export function addJpegComment(jpeg: Uint8Array, meta: ExportMeta): Uint8Array {
  const text = enc.encode(`${meta.comment} ${meta.source ? `Source: ${meta.source}` : ""}`.trim()).subarray(0, 65000);
  const seg = new Uint8Array(4 + text.length);
  seg[0] = 0xff;
  seg[1] = 0xfe;
  new DataView(seg.buffer).setUint16(2, text.length + 2);
  seg.set(text, 4);
  const out = new Uint8Array(jpeg.length + seg.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(seg, 2);
  out.set(jpeg.subarray(2), 2 + seg.length);
  return out;
}

export function svgWithMetadata(svg: string, meta: ExportMeta): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const md = `<title>${esc(meta.title)}</title><metadata>${esc(meta.comment)}${meta.source ? ` Source: ${esc(meta.source)}` : ""}</metadata>`;
  return svg.replace(/^(<svg[^>]*>)/, `$1${md}`);
}

/** Self-contained HTML snippet: inline SVG plus a link to the original post. */
export function htmlSnippet(svg: string, meta: ExportMeta, alt: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const link = meta.source
    ? `<figcaption style="font:14px system-ui,sans-serif;margin-top:8px"><a href="${esc(meta.source)}" rel="noopener">View original post</a></figcaption>`
    : `<figcaption style="font:14px system-ui,sans-serif;margin-top:8px">Custom post (not a real screenshot)</figcaption>`;
  const img = `data:image/svg+xml;base64,${typeof Buffer !== "undefined" ? Buffer.from(svg).toString("base64") : btoa(unescape(encodeURIComponent(svg)))}`;
  return `<!-- ${esc(meta.comment)} -->
<figure class="postframe" style="margin:0;max-width:100%">
  <img src="${img}" alt="${esc(alt)}" style="max-width:100%;height:auto;display:block" />
  ${link}
</figure>
`;
}

export function exportFilename(post: Post, ext: string, suffix = ""): string {
  const handle = post.author.handle.replace(/[^A-Za-z0-9_]/g, "") || "post";
  const id = post.id.replace(/[^A-Za-z0-9_-]/g, "");
  return `postframe_${handle}_${id}${suffix}.${ext}`;
}
