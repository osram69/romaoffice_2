import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkContract, contentText, extractPageLines, normalize, type ReferenceSet } from "@/lib/contract-check";
import { contractFees, emptyContract, emptyPerson, type ContractData } from "@/lib/contract-data";
import { conditionsFrom } from "@/lib/contract-draft";
import { buildContractPdf } from "@/lib/contract-pdf";
import { firstPeriodCents } from "@/lib/pricing";
import reference from "../src/assets/contract/contract-reference.json";

type Item = { page: number; x: number; y: number; text: string };
const data = (over: Partial<ContractData>): ContractData => ({ ...emptyContract(), societa: "ACME Servizi S.r.l.", durataMesi: 12, canoneEuro: 550, dataInizio: "2027-01-05", ...over });
async function build(d: ContractData) {
  const template = readFileSync(`src/assets/contract/contratto-domiciliazione${d.aggiuntiva ? "-aggiuntiva" : ""}.pdf`);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: await buildContractPdf(new Uint8Array(template), d), useSystemFonts: true, verbosity: 0 }).promise;
  const items: Item[] = [];
  for (let n = 1; n <= doc.numPages; n++) for (const it of (await (await doc.getPage(n)).getTextContent()).items) if ("str" in it && it.str.trim()) items.push({ page: n, x: it.transform[4], y: 842 - it.transform[5], text: it.str.trim() });
  return { pages: doc.numPages, items, text: contentText(await extractPageLines(doc as never)) };
}
/** The value printed in the blank at (x0..x1, baseline y) of a page. */
const at = (items: Item[], page: number, x0: number, x1: number, y: number) => items.filter(i => i.page === page && i.x >= x0 - 1 && i.x <= x1 && Math.abs(i.y - y) < 3 && !i.text.includes("_") && i.text.length < 12).map(i => i.text).join("");

test("standard contract: duration, first-period fee, renewal fee and start date fill their blanks", async () => {
  const { pages, items } = await build(data({ canonePrimoEuro: 470.25 }));
  assert.equal(pages, 16); // the 17 pages of the form without the (unused) beneficial owner's one
  assert.equal(at(items, 4, 264, 284, 575.8), "12");
  assert.equal(at(items, 4, 443, 493, 575.8), "470,25");
  assert.equal(at(items, 4, 316, 366, 627.7), "550,00");
  assert.equal(at(items, 4, 221, 241, 694.1), "12");
  assert.equal(at(items, 4, 363, 448, 694.1), "05012027");
});

test("additional contract: first period, full fee and discounted renewal fee are three different amounts", async () => {
  const { items } = await build(data({ aggiuntiva: true, canonePrimoEuro: 445.5, canoneRinnovoEuro: 495 }));
  assert.equal(at(items, 4, 263, 284, 575.8), "12");
  assert.equal(at(items, 4, 441, 492, 575.8), "445,50");
  assert.equal(at(items, 4, 81, 131, 587.3), "550,00");
  assert.equal(at(items, 4, 300, 350, 639.2), "495,00");
  assert.equal(at(items, 5, 221, 241, 112.4), "12");
  assert.equal(at(items, 5, 363, 448, 112.4), "05012027");
});

test("annexes are filled on their new pages, one page per beneficial owner", async () => {
  const owner = (cognome: string) => ({ ...emptyPerson(), cognome });
  const { pages, items } = await build(data({ a2Studio: "Studio Bianchi", telUrgenze: "0600000", rappresentante: owner("Rossi"), hasEsecutore: true, esecutore: owner("Verdi"), titolareMode: "altri", titolari: [owner("Neri"), owner("Gialli")] }));
  assert.equal(pages, 18);
  const pagesOf = (t: string) => items.filter(i => i.text === t).map(i => i.page);
  // the representative is named in section A too; each owner only on their own page
  assert.deepEqual(["0600000", "Studio Bianchi", "Rossi", "Verdi", "Neri", "Gialli"].map(pagesOf), [[9], [10], [11, 12], [13], [14], [15]]);
});

test("the clause check recognises a contract generated online and finds none of our words changed", async () => {
  for (const aggiuntiva of [false, true]) {
    const r = checkContract(reference as unknown as ReferenceSet, (await build(data({ aggiuntiva, canonePrimoEuro: 445.5, canoneRinnovoEuro: aggiuntiva ? 495 : 0 }))).text);
    assert.ok(!r.noText);
    assert.equal(r.template, aggiuntiva ? "aggiuntiva" : "standard");
    // the filled-in values are read at the end of their page, so they may show up as added text: nothing of ours is missing
    assert.deepEqual(r.findings.flatMap(f => f.diff.filter(p => p.kind === "del").map(p => normalize(p.text)).filter(Boolean)), []);
    assert.ok(r.findings.every(f => f.kind !== "missing"));
  }
});

test("fees: without a first-period price the contract states the renewal one", () => {
  assert.deepEqual(contractFees(data({})), { primo: 550, intero: 550, rinnovo: 550 });
  assert.deepEqual(contractFees(data({ canonePrimoEuro: 470.25 })), { primo: 470.25, intero: 550, rinnovo: 550 });
  assert.deepEqual(contractFees(data({ aggiuntiva: true, canoneRinnovoEuro: 495 })), { primo: 495, intero: 550, rinnovo: 495 });
  assert.deepEqual(contractFees(data({ aggiuntiva: true, canoneRinnovoEuro: 495, canonePrimoEuro: 445.5 })), { primo: 445.5, intero: 550, rinnovo: 495 });
});

test("conditions: only an additional company renews with the additional-company discount", () => {
  const client = { inizioDom: "2027-01-05", scadenzaDom: "2028-01-05", prezzoRinnovo: 550, prezzoPrimoPeriodoCents: 44550, aggiuntiva: true } as Parameters<typeof conditionsFrom>[0];
  assert.equal(conditionsFrom(client, 1000).canoneRinnovoEuro, 495);
  assert.equal(conditionsFrom({ ...client, aggiuntiva: false }, 1000).canoneRinnovoEuro, 550);
  assert.equal(conditionsFrom(client, 0).canoneRinnovoEuro, 550);
});

test("first-period price stored with an order: additional companies on any term, the others on the 6/12-month offer", () => {
  const q = { offerApplied: true, months: 12, serviceNetCents: 44550, renewalBaseCents: 55000 };
  assert.equal(firstPeriodCents(q, false), 44550);
  assert.equal(firstPeriodCents(q, true), 44550);
  assert.equal(firstPeriodCents({ ...q, months: 24 }, false), null);
  assert.equal(firstPeriodCents({ ...q, months: 24 }, true), 44550);
  assert.equal(firstPeriodCents({ ...q, serviceNetCents: 55000 }, true), null);
});
