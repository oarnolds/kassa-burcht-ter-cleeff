// A one-page PDF from text, lines and one image, written by hand like the workbook in xlsx.ts: no library for what a
// report needs. Text is in the two fonts every PDF reader has (Helvetica and Helvetica-Bold, Windows-1252), the image
// is a PNG passed on as it is (PDF reads PNG's own compression), so nothing has to be decoded here.

export type Rgb = readonly [number, number, number];
export type PdfItem =
  | { kind: "text"; x: number; y: number; size: number; font: "regular" | "bold"; text: string; color: Rgb; spacing?: number }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; width: number; color: Rgb }
  /** The page's one image, clipped to a rounded square of `radius`. */
  | { kind: "image"; x: number; y: number; width: number; height: number; radius: number };
/** Sizes in points (1/72 inch), from the bottom left of the page. */
export type PdfPage = { width: number; height: number; title: string; items: PdfItem[]; image: Uint8Array | null };

// Helvetica's widths in 1/1000 of the size, for the characters 32 to 126 (Adobe's metrics). Helvetica-Bold has the
// same widths for digits, the comma, the full stop, the space, the minus and the euro sign: all an amount is made of.
const ASCII_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667,
  611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833,
  556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/**
 * Windows-1252 for the characters outside Latin-1 that a Dutch text may have. The non-breaking space after the euro
 * sign becomes a plain one: Preview draws A0 without any width ("€84,00").
 */
const WIN_ANSI: Record<string, number> = { "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "−": 0x2d, "\u00a0": 0x20 };
const WIDE: Record<number, number> = { 0x80: 556, 0x85: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x96: 556, 0x97: 1000, 0xa0: 278 };

/** The text as Windows-1252 bytes; what that cannot hold becomes a question mark. */
function winAnsi(text: string): number[] {
  return Array.from(text, (char) => {
    const code = char.codePointAt(0)!;
    if (char in WIN_ANSI) return WIN_ANSI[char]!;
    return (code >= 32 && code <= 126) || (code >= 0xa0 && code <= 0xff) ? code : 0x3f;
  });
}

const widthOf = (byte: number): number =>
  byte >= 32 && byte <= 126 ? ASCII_WIDTHS[byte - 32]! : (WIDE[byte] ?? (byte >= 0xc0 && byte <= 0xdf ? 667 : 556));

/** The width in points of a text in Helvetica at `size`, with `spacing` points after every character but the last. */
export function textWidth(text: string, size: number, spacing = 0): number {
  const bytes = winAnsi(text);
  return (bytes.reduce((sum, byte) => sum + widthOf(byte), 0) * size) / 1000 + spacing * Math.max(bytes.length - 1, 0);
}

/** The text, or as much of it as fits in `width` followed by an ellipsis. */
export function fitText(text: string, size: number, width: number): string {
  if (textWidth(text, size) <= width) return text;
  let kept = text;
  while (kept.length > 0 && textWidth(`${kept}…`, size) > width) kept = kept.slice(0, -1);
  return `${kept.trimEnd()}…`;
}

export type PngImage = { width: number; height: number; colors: number; colorSpace: string; data: Uint8Array };

const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * A PNG as PDF can take it without decoding: 8 bits, not interlaced, grey, colour or a palette, and no transparency
 * channel. Anything else is null; the report is then made without its logo.
 */
export function pngImage(png: Uint8Array): PngImage | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.length < 33 || signature.some((byte, i) => png[i] !== byte)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  let colorType = -1;
  let palette: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let at = 8; at + 8 <= png.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      const [bitDepth, color, , , interlace] = body.subarray(8, 13);
      if (bitDepth !== 8 || interlace !== 0 || ![0, 2, 3].includes(color!)) return null;
      colorType = color!;
    } else if (type === "PLTE") palette = body;
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  if (colorType < 0 || idat.length === 0 || (colorType === 3 && !palette)) return null;
  const data = new Uint8Array(idat.reduce((sum, part) => sum + part.length, 0));
  idat.reduce((at, part) => (data.set(part, at), at + part.length), 0);
  const colorSpace =
    colorType === 0 ? "/DeviceGray" : colorType === 2 ? "/DeviceRGB" : `[/Indexed /DeviceRGB ${palette!.length / 3 - 1} <${hex(palette!)}>]`;
  return { width, height, colors: colorType === 2 ? 3 : 1, colorSpace, data };
}

const num = (value: number) => String(Math.round(value * 100) / 100);
const rgb = ([r, g, b]: Rgb) => `${num(r)} ${num(g)} ${num(b)}`;

/** A rounded square as a clipping path: four sides and four quarter circles (Bézier curves). */
function roundedClip(x: number, y: number, w: number, h: number, r: number): string {
  const k = r * 0.5523;
  return [
    `${num(x + r)} ${num(y)} m`,
    `${num(x + w - r)} ${num(y)} l`,
    `${num(x + w - r + k)} ${num(y)} ${num(x + w)} ${num(y + r - k)} ${num(x + w)} ${num(y + r)} c`,
    `${num(x + w)} ${num(y + h - r)} l`,
    `${num(x + w)} ${num(y + h - r + k)} ${num(x + w - r + k)} ${num(y + h)} ${num(x + w - r)} ${num(y + h)} c`,
    `${num(x + r)} ${num(y + h)} l`,
    `${num(x + r - k)} ${num(y + h)} ${num(x)} ${num(y + h - r + k)} ${num(x)} ${num(y + h - r)} c`,
    `${num(x)} ${num(y + r)} l`,
    `${num(x)} ${num(y + r - k)} ${num(x + r - k)} ${num(y)} ${num(x + r)} ${num(y)} c`,
    "h W n",
  ].join("\n");
}

function contents(items: PdfItem[], withImage: boolean): string {
  return items
    .map((item) => {
      if (item.kind === "text") {
        const font = item.font === "bold" ? "/F2" : "/F1";
        return `q BT ${font} ${num(item.size)} Tf ${num(item.spacing ?? 0)} Tc ${rgb(item.color)} rg 1 0 0 1 ${num(item.x)} ${num(item.y)} Tm <${hex(winAnsi(item.text)).toUpperCase()}> Tj ET Q`;
      }
      if (item.kind === "line") {
        return `q ${rgb(item.color)} RG ${num(item.width)} w ${num(item.x1)} ${num(item.y1)} m ${num(item.x2)} ${num(item.y2)} l S Q`;
      }
      if (!withImage) return "";
      return `q\n${roundedClip(item.x, item.y, item.width, item.height, item.radius)}\n${num(item.width)} 0 0 ${num(item.height)} ${num(item.x)} ${num(item.y)} cm /Im1 Do Q`;
    })
    .filter((line) => line !== "")
    .join("\n");
}

/** UTF-16 with its byte order mark, as hex: how a PDF holds a title outside Latin-1. */
const utf16 = (text: string) => `<FEFF${Array.from(text, (char) => char.charCodeAt(0).toString(16).padStart(4, "0")).join("").toUpperCase()}>`;

export function buildPdf(page: PdfPage): Uint8Array {
  const encoder = new TextEncoder();
  const image = page.image ? pngImage(page.image) : null;
  const stream = encoder.encode(contents(page.items, image !== null));
  const objects: (string | [string, Uint8Array])[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >>${image ? " /XObject << /Im1 8 0 R >>" : ""} >> /Contents 4 0 R >>`,
    [`<< /Length ${stream.length} >>`, stream],
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Title ${utf16(page.title)} /Producer (Kassa) >>`,
  ];
  if (image) {
    objects.push([
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${image.colorSpace} /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${image.colors} /BitsPerComponent 8 /Columns ${image.width} >> /Length ${image.data.length} >>`,
      image.data,
    ]);
  }

  const chunks: Uint8Array[] = [];
  let length = 0;
  const write = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  // The second line's bytes above 127 tell a program the file holds binary data.
  write("%PDF-1.4\n");
  write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(length);
    if (typeof object === "string") write(`${index + 1} 0 obj\n${object}\nendobj\n`);
    else {
      write(`${index + 1} 0 obj\n${object[0]}\nstream\n`);
      write(object[1]);
      write("\nendstream\nendobj\n");
    }
  });
  const xref = length;
  write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`);
  write(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  chunks.reduce((at, chunk) => (out.set(chunk, at), at + chunk.length), 0);
  return out;
}
