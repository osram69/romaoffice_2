/**
 * Rebuilds src/assets/contract/contract-reference.json, the clause text that "Carica e Processa" > "Verifica clausole"
 * compares returned contracts against. Run it again whenever the contract templates in src/assets/contract change
 * (for example after updating a clause):  npx tsx scripts/build-contract-reference.ts
 *
 * Sources: the two blank contracts the online wizard fills in (same clauses as the Word files sent by reception) and the
 * two previous 20-clause contracts, kept because signed copies of them still come back.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { buildReferenceChunks, contentText, extractPageLines, type ReferenceSet } from "../src/lib/contract-check";

async function chunksOf(file: string) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), useSystemFonts: true, verbosity: 0 }).promise;
  return buildReferenceChunks(contentText(await extractPageLines(doc as never)));
}

(async () => {
  const dir = "src/assets/contract";
  const set: ReferenceSet = {
    standard: await chunksOf(`${dir}/contratto-domiciliazione.pdf`), aggiuntiva: await chunksOf(`${dir}/contratto-domiciliazione-aggiuntiva.pdf`),
    standardPrecedente: await chunksOf(`${dir}/contratto-domiciliazione-precedente.pdf`), aggiuntivaPrecedente: await chunksOf(`${dir}/contratto-domiciliazione-aggiuntiva-precedente.pdf`),
  };
  writeFileSync(`${dir}/contract-reference.json`, JSON.stringify(set, null, 1) + "\n");
  console.log(Object.entries(set).map(([name, chunks]) => `${name}: ${chunks.length} blocchi`).join(", "));
})();
