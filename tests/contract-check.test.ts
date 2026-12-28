import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMPLATES, buildReferenceChunks, checkContract, compactDiff, contentText, extractPageLines, wordDiff, type ReferenceSet, type TemplateName } from "@/lib/contract-check";
import reference from "../src/assets/contract/contract-reference.json";

const ref = reference as unknown as ReferenceSet;
async function templateText(name: string) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`src/assets/contract/${name}`)), useSystemFonts: true, verbosity: 0 }).promise;
  return contentText(await extractPageLines(doc as never));
}

const FILES: Record<TemplateName, string> = {
  standard: "contratto-domiciliazione.pdf", aggiuntiva: "contratto-domiciliazione-aggiuntiva.pdf",
  standardPrecedente: "contratto-domiciliazione-precedente.pdf", aggiuntivaPrecedente: "contratto-domiciliazione-aggiuntiva-precedente.pdf",
};

test("each contract, current or previous, matches its own reference and is recognised", async () => {
  for (const name of TEMPLATES) {
    const r = checkContract(ref, await templateText(FILES[name]));
    assert.ok(!r.noText && r.template === name && r.findings.length === 0 && r.ok === r.total, name);
  }
});

test("the reference JSON is up to date with the template PDFs (run scripts/build-contract-reference.ts if this fails)", async () => {
  for (const name of TEMPLATES) assert.deepEqual(buildReferenceChunks(await templateText(FILES[name])), ref[name], name);
});

test("customer data, the fee and the start date may differ without any warning", async () => {
  let t = await templateText("contratto-domiciliazione.pdf");
  t = t.replace(/(10\. DURATA\s+)Il servizio di domiciliazione avrà durata di _+ mesi a partire dalla data del [_/]+\./, "$1Il servizio di domiciliazione avrà durata di 24 mesi a partire dalla data del 05/01/2027.");
  t = t.replace(/(9\. CANONE\s+)Il canone[^]*?(I pagamenti andranno)/, "$1Il canone per il primo periodo è di 470,25 + IVA. $2");
  t = t.replace(/(per lo stesso periodo è di) € _+ \+ IVA/, "$1 € 550,00 + IVA");
  assert.ok(/24 mesi/.test(t) && /470,25/.test(t) && /550,00/.test(t), "the test texts exist in the template");
  const r = checkContract(ref, t);
  assert.ok(!r.noText && r.findings.length === 0);
});

test("a changed number, a removed sentence and an added sentence are all reported", async () => {
  const base = await templateText("contratto-domiciliazione.pdf");
  const changed = checkContract(ref, base.replace("almeno 30 giorni prima, se proviene", "almeno 5 giorni prima, se proviene"));
  assert.ok(!changed.noText && changed.findings.length === 1 && changed.findings[0].kind === "changed");
  assert.ok(changed.findings[0].diff.some(d => d.kind === "del" && /30/.test(d.text)) && changed.findings[0].diff.some(d => d.kind === "add" && /5/.test(d.text)));

  const sentence = "Il subentro è subordinato alla sottoscrizione degli allegati (incluso antiriciclaggio) e al pagamento di una fee amministrativa di € 50,00 + IVA.";
  assert.ok(base.includes(sentence), "test sentence exists in the template");
  const removed = checkContract(ref, base.replace(sentence, ""));
  assert.ok(!removed.noText && removed.findings.length >= 1 && removed.findings.some(f => f.diff.some(d => d.kind === "del" && /subentro/.test(d.text))));

  const added = checkContract(ref, base.replace(sentence, `${sentence} Il DOMICILIATARIO rimborserà ogni canone versato in caso di recesso anticipato.`));
  assert.ok(!added.noText && added.findings.some(f => /rimborser/.test(f.found)));
});

test("spacing, line breaks, hyphenation, quotes and letter case do not count as changes", async () => {
  const base = await templateText("contratto-domiciliazione.pdf");
  const noisy = base.replace(/ il /g, "   il\n").replace(/domiciliazione/g, "domicilia-\nzione").replace(/’/g, "'");
  const r = checkContract(ref, noisy);
  assert.ok(!r.noText && r.findings.length === 0);
});

test("a PDF without text (a scan) is reported as not checkable", () => {
  const r = checkContract(ref, "pagina 1 pagina 2");
  assert.ok(r.noText);
});

test("word diff marks removed and added words", () => {
  const parts = wordDiff("entro 30 giorni dalla data", "entro 10 giorni dalla data");
  assert.deepEqual(parts.filter(p => p.kind !== "same").map(p => `${p.kind}:${p.text}`), ["add:10", "del:30"]);
});

test("the letterhead glued into the middle of a sentence at a page break is not a difference", async () => {
  const base = await templateText("contratto-domiciliazione.pdf");
  const head = "ROMAOFFICESHARING UFFICI ARREDATI ROMAOFFICESHARING by CUBE Engineering S.r.l. -  Via Venti Settembre 118 – 00187 Roma - info@romaofficesharing.it Tel. 06 21 11.6268  - Fax. 06 56 56 6783  – www.romaofficesharing.it N. ISCR. REG. IMPR. ROMA / C.F. / P. IVA: 12870461006  - REA: RM-1406493 - cubeng@pec.it";
  const glued = base.replace("verranno calcolati", `verranno ${head} 3 calcolati`).replace("il DOMICILIATARIO è espressamente", `il DOMICILIATARIO è espressamente CUBE Engineering S.r.l. Via Venti Settembre 118 00187 Roma info@romaofficesharing.it N. ISCR. REG. IMPR. ROMA C.F. P. IVA: 12870461006 REA: RM-1406493 cubeng@pec.it`);
  assert.notEqual(glued, base);
  const r = checkContract(ref, glued);
  assert.ok(!r.noText && r.findings.every(f => !/CUBE Engineering/i.test(f.found + f.reference)), "no letterhead in any finding");
});

test("compactDiff keeps only the context around the changes", () => {
  const parts = wordDiff("uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici 30 giorni diciassette diciotto diciannove venti ventuno ventidue ventitre ventiquattro venticinque ventisei", "uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici 5 giorni diciassette diciotto diciannove venti ventuno ventidue ventitre ventiquattro venticinque ventisei");
  const text = compactDiff(parts).map(p => p.text).join(" ");
  assert.match(text, /^… /);
  assert.ok(!/\buno\b/.test(text) && /sedici/.test(text) && /diciassette/.test(text));
});
