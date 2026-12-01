import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { CUBE_FOOTER_PNG, CUBE_HEADER_PNG, CUBE_STAMP_PNG } from "./cube-letterhead";

// Last page of the legal-address (sede legale) request module: Cube Engineering authorises the customer to use the
// address as its registered office. It is a letter on its own page, modelled on the signed sample "AUT059/26".
export const DOMICILIATION_ADDRESS = "Via Venti Settembre 118 - 00187 - Roma";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const SIDE = 62;
const INK = rgb(0, 0, 0);

/** "2026-11-13" -> "13/11/2026"; anything else is returned as is. */
export function italianDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Rome-time parts of a moment, as numbers. */
function romeParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour") % 24, minute: get("minute") };
}

/**
 * Protocol number of the letter, derived from the moment the request was made (Rome time), so the same order always
 * gets the same number and two orders get different ones: "AUT" + day of the year (3 digits) - hour and minute, / year.
 * E.g. a request of 1 December 2026 at 10:30 is "AUT335-1030/26".
 */
export function authorizationProtocol(date: Date): string {
  const { year, month, day, hour, minute } = romeParts(date);
  const dayOfYear = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
  const pad = (n: number, len: number) => String(n).padStart(len, "0");
  return `AUT${pad(dayOfYear, 3)}-${pad(hour, 2)}${pad(minute, 2)}/${pad(year % 100, 2)}`;
}

type Span = { text: string; bold?: boolean };

/** The body of the letter as styled spans (company name and address in bold, like the sample). */
export function authorizationBody(opts: { companyName: string; startDate: string; companyExists: boolean }): Span[] {
  const company = opts.companyName.replace(/\s+/g, " ").trim();
  return [
    { text: "Con la presente la società domiciliante CUBE Engineering s.r.l., autorizza la società " },
    ...(opts.companyExists ? [] : [{ text: "in corso di costituzione " }]),
    { text: company, bold: true },
    { text: " ad utilizzare l'indirizzo di " },
    { text: DOMICILIATION_ADDRESS, bold: true },
    { text: `, quale propria sede legale all'interno dei relativi documenti societari e pratiche notarili a partire dalla data del ${italianDate(opts.startDate)}.` },
  ];
}

// pdf-lib measures text with kerning but draws it without, so a word would come out wider than measured and run into the
// next one: widths are summed glyph by glyph instead, which matches what is drawn.
const measure = (font: PDFFont, text: string, size: number) => [...text].reduce((sum, ch) => sum + font.widthOfTextAtSize(ch, size), 0);

function wrapSpans(spans: Span[], regular: PDFFont, bold: PDFFont, size: number, width: number): Span[][] {
  const lines: Span[][] = []; let line: Span[] = []; let used = 0;
  // A space goes between two words only where the text has whitespace: ", quale" after a bold span stays glued to it.
  let gap = false; // whitespace seen since the last word
  for (const span of spans) {
    const font = span.bold ? bold : regular;
    const words = span.text.split(/\s+/);
    words.forEach((word, i) => {
      if (i > 0 || /^\s/.test(span.text)) gap = true;
      if (!word) return;
      const spaceW = gap && line.length ? measure(regular, " ", size) : 0;
      const w = measure(font, word, size);
      if (line.length && used + spaceW + w > width) { lines.push(line); line = []; used = 0; gap = false; }
      const prefix = gap && line.length ? " " : "";
      line.push({ text: prefix + word, bold: span.bold });
      used += (prefix ? measure(regular, " ", size) : 0) + w;
      gap = false;
    });
  }
  if (line.length) lines.push(line);
  return lines;
}

function drawSpans(page: PDFPage, line: Span[], x: number, y: number, size: number, regular: PDFFont, bold: PDFFont) {
  let cursor = x;
  for (const span of line) {
    const font = span.bold ? bold : regular;
    page.drawText(span.text, { x: cursor, y, size, font, color: INK });
    cursor += measure(font, span.text, size);
  }
}

/** `date` is when the request was made: it dates the letter and gives its protocol number. The current address is
 * printed under the company name only for a company that already exists; a new one has just its name. */
export type AuthorizationInput = { companyName: string; representativeName: string; startDate: string; companyExists: boolean; shortRef: string; date: Date; companyAddress?: string; companyCap?: string; companyCity?: string; companyCountry?: string };

/** Lines under the company name: the street, then "CAP City" (and the country when it is not Italy). Empty for a new company. */
export function addresseeAddressLines(input: Pick<AuthorizationInput, "companyExists" | "companyAddress" | "companyCap" | "companyCity" | "companyCountry">): string[] {
  if (!input.companyExists) return [];
  const clean = (value?: string) => (value ?? "").replace(/\s+/g, " ").trim();
  const country = clean(input.companyCountry);
  return [clean(input.companyAddress), [clean(input.companyCap), clean(input.companyCity)].filter(Boolean).join(" "), /^(italia|italy|it)$/i.test(country) ? "" : country].filter(Boolean);
}

export async function appendAuthorizationPage(pdf: PDFDocument, input: AuthorizationInput): Promise<void> {
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const boldItalic = await pdf.embedFont(StandardFonts.TimesRomanBoldItalic);

  const header = await pdf.embedPng(Buffer.from(CUBE_HEADER_PNG, "base64"));
  const headerW = PAGE_W - SIDE * 2;
  const headerH = headerW * (header.height / header.width);
  page.drawImage(header, { x: SIDE, y: PAGE_H - 40 - headerH, width: headerW, height: headerH });

  const footer = await pdf.embedPng(Buffer.from(CUBE_FOOTER_PNG, "base64"));
  const footerW = 430;
  const footerH = footerW * (footer.height / footer.width);
  page.drawImage(footer, { x: (PAGE_W - footerW) / 2, y: 22, width: footerW, height: footerH });

  // Addressee, right of centre
  const addresseeX = 300;
  let y = PAGE_H - 40 - headerH - 52;
  const company = input.companyName.replace(/\s+/g, " ").trim();
  page.drawText("Spett.le ", { x: addresseeX, y, size: 10.5, font: regular, color: INK });
  const labelW = measure(regular, "Spett.le ", 10.5);
  const nameLines = wrapSpans([{ text: company, bold: true }], regular, bold, 14, PAGE_W - SIDE - addresseeX - labelW);
  nameLines.forEach((line, i) => drawSpans(page, line, addresseeX + labelW, y - i * 17, 14, regular, bold));
  y -= (nameLines.length - 1) * 17;
  const addressLines = addresseeAddressLines(input);
  addressLines.forEach((line, i) => page.drawText(line, { x: addresseeX + labelW, y: y - 16 - i * 13.5, size: 10.5, font: regular, color: INK }));
  y -= addressLines.length ? 16 + (addressLines.length - 1) * 13.5 + 40 : 56;
  const contact = input.representativeName.replace(/\s+/g, " ").trim();
  if (contact) { page.drawText(`c.a. ${contact}`, { x: addresseeX, y, size: 9.5, font: bold, color: INK }); y -= 22; }

  // Date and reference
  y -= 52;
  const date = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(input.date);
  page.drawText(`Roma, ${date}`, { x: SIDE, y, size: 11, font: regular, color: INK });
  y -= 14;
  page.drawText(`Prot. n. ${authorizationProtocol(input.date)}`, { x: SIDE, y, size: 10, font: boldItalic, color: INK });
  y -= 13;
  page.drawText(`Rif. pratica n. ${input.shortRef}`, { x: SIDE, y, size: 8.5, font: regular, color: INK });

  // Subject
  y -= 52;
  page.drawText("Oggetto:", { x: SIDE, y, size: 12, font: bold, color: INK });
  const subjectX = SIDE + measure(bold, "Oggetto:", 12);
  page.drawRectangle({ x: SIDE, y: y - 2, width: subjectX - SIDE, height: 0.8, color: INK });
  page.drawText("Autorizzazione utilizzo indirizzo domiciliante", { x: subjectX + 2, y, size: 12, font: bold, color: INK });

  // Body
  y -= 56;
  const bodySize = 12;
  for (const line of wrapSpans(authorizationBody(input), regular, bold, bodySize, PAGE_W - SIDE * 2)) {
    drawSpans(page, line, SIDE, y, bodySize, regular, bold);
    y -= bodySize * 1.9;
  }

  // Stamp and signature of Cube Engineering
  const stamp = await pdf.embedPng(Buffer.from(CUBE_STAMP_PNG, "base64"));
  const stampW = 130;
  const stampH = stampW * (stamp.height / stamp.width);
  page.drawImage(stamp, { x: 372, y: y - 50 - stampH, width: stampW, height: stampH });
}
