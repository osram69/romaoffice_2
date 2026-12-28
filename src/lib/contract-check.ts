/**
 * Quick check that a returned contract still carries our clauses unchanged ("Carica e Processa" > "Verifica clausole").
 *
 * The contract we send is a Word file; the customer returns a PDF. The text of that PDF is compared with the text of the
 * contract template (the same PDFs the online wizard fills in, in src/assets/contract). What is compared is the body of
 * the contract: all the clauses and the line accepting the clauses under art. 1341 c.c. The parts that legitimately change
 * from customer to customer are left out: the parties' data before clause 1, the fees in clause 9, the start date and
 * duration in clause 10, the signatures, and the annexes.
 *
 * The comparison ignores everything that is not a letter or a digit (spaces, line breaks, hyphenation, quotes), so only
 * a real change of wording or numbers shows up. It detects words changed, clauses removed and text added between
 * clauses. It cannot read a scanned PDF (no text layer): then it says so.
 */
// gap: the chunk starts a segment, so what precedes it in the contract is not compared (customer data, fee, dates).
export type RefChunk = { section: string; label: string | null; text: string; gap?: true };
// The "Precedente" ones are the 20-clause contracts in use until December 2026: copies signed on them still come back.
export const TEMPLATES = ["standard", "aggiuntiva", "standardPrecedente", "aggiuntivaPrecedente"] as const;
export type TemplateName = (typeof TEMPLATES)[number];
export type ReferenceSet = Record<TemplateName, RefChunk[]>;
export type DiffPart = { kind: "same" | "del" | "add"; text: string };
export type Finding = { kind: "changed" | "missing" | "inserted"; section: string; label: string | null; reference: string; found: string; diff: DiffPart[] };
export type CheckReport =
  | { noText: true; chars: number }
  | { noText: false; template: TemplateName; total: number; ok: number; findings: Finding[]; truncated: number };

const CHUNK_WORDS = 30;
const MIN_INSERT_CHARS = 12;
const MAX_FINDINGS = 40;
const MIN_TEXT_CHARS = 3000;

export const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const words = (s: string) => s.split(/\s+/).filter(Boolean);

/** Lines of every page of a PDF, from pdf.js text items (browser or node: only `str` and `hasEOL` are used). */
export async function extractPageLines(doc: { numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }> }): Promise<string[][]> {
  const pages: string[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    const lines: string[] = []; let current = "";
    for (const item of content.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof item.str !== "string") continue;
      current += item.str;
      if (item.hasEOL) { lines.push(current); current = ""; }
    }
    if (current) lines.push(current);
    pages.push(lines);
  }
  return pages;
}

/** Flattens the pages into one text, dropping the lines that repeat on most pages (letterhead, "3 di 16" footers). */
export function contentText(pages: string[][]): string {
  const key = (l: string) => l.normalize("NFKC").toLowerCase().replace(/\d+/g, "#").replace(/[^\p{L}#]+/gu, "");
  const counts = new Map<string, number>();
  for (const page of pages) for (const k of new Set(page.map(key).filter(Boolean))) counts.set(k, (counts.get(k) ?? 0) + 1);
  const limit = Math.max(3, Math.ceil(pages.length * 0.6));
  const keep = (l: string) => { const k = key(l); return Boolean(k) && (pages.length < 3 || (counts.get(k) ?? 0) < limit); };
  return pages.flatMap(page => page.filter(keep)).join(" ").replace(/\s+/g, " ").trim();
}

// A section heading is "9." followed by words written entirely in capitals ("9. CANONE", "5. OBBLIGHI DEL CLIENTE").
const isHeadingWord = (w: string) => /^[A-ZÀ-Ý][A-ZÀ-Ý'’\/\-–,]+$/.test(w) || w === "E" || w === "/";

/** Cuts the template text into the segments to compare and those into chunks of ~30 words labelled with their clause. */
export function buildReferenceChunks(rawText: string): RefChunk[] {
  const text = stripLetterhead(words(rawText)).join(" "); // the letterhead may be glued into the text at a page break
  const start = text.search(/1\.\s*ELEZIONE DI DOMICILIO/);
  const letto = text.search(/Letto approvato e sottoscritto/);
  const art1341 = text.search(/Ai sensi dell.art\. 1341/);
  if (start < 0 || letto < start) throw new Error("Struttura del contratto non riconosciuta (da 1. ELEZIONE DI DOMICILIO a Letto approvato e sottoscritto)");
  let body = text.slice(start, letto);
  const tail = art1341 > letto ? text.slice(art1341).replace(/(Timbro e firma CLIENTE)[\s\S]*$/, "$1") : "";
  // Fees (clause 9) and start date / duration (clause 10) are customer-specific: skip from the heading, or from the renewal
  // sentence (missing in the previous contracts), to the first fixed sentence.
  const cuts: [RegExp, RegExp, "optional"?][] = [[/9\.\s*CANONE/, /I pagamenti andranno effettuati/], [/Alla scadenza, il canone di rinnovo per lo stesso periodo è di/, /salvo diversa misura comunicata/, "optional"], [/10\.\s*DURATA/, /Il servizio si intenderà tacitamente/]];
  const segments: string[] = [];
  for (const [heading, resume, optional] of cuts) {
    const h = heading.exec(body); if (!h && optional) continue; if (!h) throw new Error(`Titolo non trovato: ${heading}`);
    const afterHeading = h.index + h[0].length;
    const r = resume.exec(body.slice(afterHeading)); if (!r) throw new Error(`Testo fisso non trovato: ${resume}`);
    segments.push(body.slice(0, afterHeading)); body = body.slice(afterHeading + r.index);
  }
  segments.push(body);
  if (tail) segments.push(tail);

  const chunks: RefChunk[] = []; let section = ""; let label: string | null = null;
  for (const [segmentIndex, segment] of segments.entries()) {
    const ws = words(segment);
    for (let i = 0; i < ws.length; i += CHUNK_WORDS) {
      const slice = ws.slice(i, i + CHUNK_WORDS);
      let named = { section, label };
      for (let j = 0; j < slice.length; j++) {
        const w = slice[j];
        if (/^\d{1,2}\.$/.test(w) && j + 1 < slice.length + 1 && ws[i + j + 1] !== undefined && isHeadingWord(ws[i + j + 1])) {
          const title: string[] = []; for (let k = i + j + 1; k < ws.length && isHeadingWord(ws[k]); k++) title.push(ws[k]);
          section = `${w} ${title.join(" ")}`; label = null;
        } else if (/^\d{1,2}\.\d{1,2}\.?$/.test(w)) label = w.replace(/\.$/, "");
        // A chunk is named after where it starts (its first words may be the heading itself).
        if (j === 1) named = { section, label };
      }
      chunks.push({ section: named.section || section, label: named.label, text: slice.join(" "), ...(i === 0 && segmentIndex > 0 ? { gap: true as const } : {}) });
    }
  }
  return chunks;
}

// The letterhead printed at the top of every page. Some PDFs glue it into the middle of a sentence (the text of the page
// before and after it runs on), so it is removed wherever it appears; a split into lines, dashes or slashes make no difference.
const LETTERHEAD = [
  "romaofficesharingufficiarredati", "romaofficesharingby",
  "cubeengineeringsrlviaventisettembre11800187romainforomaofficesharingit",
  "tel0621116268fax0656566783wwwromaofficesharingit",
  "niscrregimprromacfpiva12870461006rearm1406493cubengpecit",
];
export function stripLetterhead(ws: string[]): string[] {
  const out: string[] = []; let i = 0;
  while (i < ws.length) {
    let skip = 0;
    for (const piece of LETTERHEAD) {
      let acc = ""; let j = i;
      while (j < ws.length && acc.length < piece.length) { acc += normalize(ws[j]); j++; if (!piece.startsWith(acc)) break; }
      if (acc === piece) { skip = j - i; break; }
    }
    if (skip) i += skip; else out.push(ws[i++]);
  }
  return out;
}

type Mapped = { n: string; start: number[]; end: number[]; raw: string[] };
function mapUpload(text: string): Mapped {
  const raw = stripLetterhead(words(text)); let n = ""; const start: number[] = []; const end: number[] = [];
  for (const w of raw) { start.push(n.length); n += normalize(w); end.push(n.length); }
  return { n, start, end, raw };
}
/** The raw words of the upload whose letters lie inside [a, b) of the normalized text. */
function rawBetween(m: Mapped, a: number, b: number, maxWords: number): string {
  const out: string[] = [];
  for (let i = 0; i < m.raw.length && out.length < maxWords; i++) if (m.end[i] > a && m.start[i] < b && m.end[i] > m.start[i]) out.push(m.raw[i]);
  return out.join(" ");
}

/** Shows only the changes with a few words of context around them ("…" for what is left out). */
export function compactDiff(parts: DiffPart[], context = 8): DiffPart[] {
  return parts.map((part, index) => {
    if (part.kind !== "same") return part;
    const ws = words(part.text); const first = index === 0; const last = index === parts.length - 1;
    // the words kept before the next change (end of this run) and after the previous one (start of this run)
    const keepStart = first ? 0 : context, keepEnd = last ? 0 : context;
    if (ws.length <= keepStart + keepEnd + 2) return part;
    const pieces = [...(keepStart ? [ws.slice(0, keepStart).join(" ")] : []), "…", ...(keepEnd ? [ws.slice(ws.length - keepEnd).join(" ")] : [])];
    return { kind: "same" as const, text: pieces.join(" ") };
  });
}

/** Word-level difference (LCS) between the reference and what was found, comparing words without punctuation or case. */
export function wordDiff(reference: string, found: string): DiffPart[] {
  const a = words(reference), b = words(found);
  const na = a.map(normalize), nb = b.map(normalize);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = na[i] === nb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const parts: DiffPart[] = []; const push = (kind: DiffPart["kind"], text: string) => { const last = parts[parts.length - 1]; if (last && last.kind === kind) last.text += ` ${text}`; else parts.push({ kind, text }); };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && na[i] === nb[j]) { push("same", b[j]); i++; j++; }
    else if (j < b.length && (i === a.length || dp[i][j + 1] >= dp[i + 1][j])) { push("add", b[j]); j++; }
    else { push("del", a[i]); i++; }
  }
  return parts;
}

function checkAgainst(chunks: RefChunk[], m: Mapped) {
  const findings: Finding[] = []; let ok = 0; let cursor = 0; let prevFound = false;
  const norms = chunks.map(c => normalize(c.text));
  let missingRun: number[] = [];
  const flushMissing = (foundStart: number | null) => {
    if (!missingRun.length) return;
    const refText = missingRun.map(k => chunks[k].text).join(" ");
    const gapEnd = foundStart ?? Math.min(m.n.length, cursor + norms[missingRun[0]].length * missingRun.length * 2);
    const found = gapEnd > cursor ? rawBetween(m, cursor, gapEnd, words(refText).length * 3) : "";
    const first = chunks[missingRun[0]];
    findings.push({ kind: found ? "changed" : "missing", section: first.section, label: first.label, reference: refText, found, diff: found ? wordDiff(refText, found) : [] });
    missingRun = [];
  };
  chunks.forEach((chunk, k) => {
    const idx = m.n.indexOf(norms[k], cursor);
    if (idx < 0) { missingRun.push(k); prevFound = false; return; }
    flushMissing(idx);
    if (prevFound && !chunk.gap && idx - cursor >= MIN_INSERT_CHARS) {
      const found = rawBetween(m, cursor, idx, 120);
      findings.push({ kind: "inserted", section: chunk.section, label: chunk.label, reference: "", found, diff: [{ kind: "add", text: found }] });
    }
    ok++; cursor = idx + norms[k].length; prevFound = true;
  });
  flushMissing(null);
  return { ok, findings };
}

/** Compares the returned contract's text with every template and reports against the closer one. */
export function checkContract(reference: ReferenceSet, uploadedText: string): CheckReport {
  const m = mapUpload(uploadedText);
  if (m.n.length < MIN_TEXT_CHARS) return { noText: true, chars: m.n.length };
  const runs = TEMPLATES.map(template => ({ template, ...checkAgainst(reference[template], m) }));
  const best = runs.reduce((a, b) => (b.ok > a.ok ? b : a));
  return { noText: false, template: best.template, total: reference[best.template].length, ok: best.ok, findings: best.findings.slice(0, MAX_FINDINGS), truncated: Math.max(0, best.findings.length - MAX_FINDINGS) };
}
