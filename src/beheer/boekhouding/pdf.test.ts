import { describe, expect, it } from "vitest";
import logoUrl from "../../../public/pwa-512.png?inline";
import { formatEuro } from "../../../shared/money";
import { buildPdf, fitText, pngImage, textWidth, type PdfPage } from "./pdf";

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
// The app's own icon, inlined by Vite as a data URL.
const logo = Uint8Array.from(atob(logoUrl.split(",")[1]!), (char) => char.charCodeAt(0));
const ink = [0, 0, 0] as const;
const page = (extra: Partial<PdfPage> = {}): PdfPage => ({
  width: 842,
  height: 595,
  title: "Balans per 1 december 2026",
  image: null,
  items: [{ kind: "text", x: 48, y: 500, size: 10, font: "regular", text: formatEuro(100), color: ink }],
  ...extra,
});

describe("textWidth", () => {
  it("measures Helvetica: digits 556, comma and space 278, the euro sign 556, per 1000 of the size", () => {
    expect(textWidth(formatEuro(100), 10)).toBeCloseTo(27.8);
    expect(textWidth("Il", 10)).toBeCloseTo(5);
  });
});

describe("fitText", () => {
  it("leaves a text that fits, and shortens one that does not with an ellipsis, within the width", () => {
    expect(fitText("1010 ING betaalrekening", 10, 300)).toBe("1010 ING betaalrekening");
    const long = "0135 Afschrijving speeltoestellen en inventaris en nog veel meer woorden";
    const fitted = fitText(long, 10, 150);
    expect(fitted.endsWith("…")).toBe(true);
    expect(long.startsWith(fitted.slice(0, -1))).toBe(true);
    expect(textWidth(fitted, 10)).toBeLessThanOrEqual(150);
  });
});

describe("pngImage", () => {
  it("reads the speeltuin's logo: a palette PNG, kept compressed as it is", () => {
    const image = pngImage(logo)!;
    expect(image).toMatchObject({ width: 512, height: 512, colors: 1 });
    expect(image.colorSpace).toMatch(/^\[\/Indexed \/DeviceRGB 4 <[0-9a-f]{30}>\]$/);
    expect(image.data.length).toBe(2041);
  });

  it("refuses what is not a PNG it can pass on", () => {
    expect(pngImage(new TextEncoder().encode("GIF89a"))).toBeNull();
  });
});

describe("buildPdf", () => {
  it("writes a PDF whose cross-reference table points at every object", () => {
    const text = latin1(buildPdf(page({ image: logo, items: [...page().items, { kind: "image", x: 48, y: 511, width: 36, height: 36, radius: 7 }] })));
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    const xref = Number(/startxref\n(\d+)\n/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    expect(offsets.length).toBeGreaterThanOrEqual(8);
    offsets.forEach((offset, index) => expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`));
    expect(text).toContain("/Subtype /Image /Width 512 /Height 512");
    expect(text).toContain("/DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 512 >>");
    expect(text).toContain("/Im1 Do");
  });

  it("writes text in Windows-1252 as hex, the euro sign as 80 and a non-breaking space as a plain one", () => {
    const text = latin1(buildPdf(page()));
    // A0 is drawn without width by Preview: "€84,00". A plain space keeps "€ 84,00".
    expect(text).toContain("<8020312C3030> Tj");
    expect(text).toContain("/BaseFont /Helvetica /Encoding /WinAnsiEncoding");
    expect(text).toContain("/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding");
    // The title as the PDF viewer shows it, in UTF-16.
    expect(text).toContain("/Title <FEFF00420061006C0061006E0073");
  });

  it("has no image object without a logo", () => {
    const text = latin1(buildPdf(page()));
    expect(text).not.toContain("/XObject");
    expect(text).not.toContain("/Subtype /Image");
  });
});
