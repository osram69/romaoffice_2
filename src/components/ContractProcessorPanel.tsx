"use client";
import { fetchClientUpload } from "@/lib/client-upload-fetch";
import { checkContract, compactDiff, contentText, extractPageLines, type CheckReport } from "@/lib/contract-check";
import { useEffect, useRef, useState } from "react";
import { PenLine, Trash2, Undo2 } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { getFirmaDomiciliatarioAction } from "@/app/gestione-domiciliazioni-x9k2m7/actions";
import { uploadDomDocumentAction } from "@/app/gestione-domiciliazioni-x9k2m7/actions";

// pdf.js is only used here (to rasterize the operator's own uploaded PDF into thumbnails — pdf-lib
// can assemble PDFs but can't render one to an image, same limitation noted in escl-scanner.ts) so
// it's loaded from a CDN as an ES module rather than added as a project dependency, mirroring the
// CDN-loaded TinyMCE pattern already used elsewhere (ScadenzaEmailPanel and friends).
// Pinned to a mature release rather than "latest": 6.x relies on very recent JS engine features
// (a brand-new Map method) that threw "getOrInsertComputed is not a function" in production —
// 4.10.38 is the final, widely-deployed 4.x release and doesn't have that problem.
const PDFJS_VERSION = "4.10.38";
type PdfjsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfjsModule> | null = null;
function loadPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const mod = (await import(
        /* webpackIgnore: true */ `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`
      )) as PdfjsModule;
      mod.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.mjs`;
      return mod;
    })();
  }
  return pdfjsPromise;
}

type Zone = "con" | "all" | "mod" | "avc" | "doc";
const ZONES: { key: Zone; label: string }[] = [
  { key: "con", label: "Contratto" },
  { key: "all", label: "Allegato 1" },
  { key: "mod", label: "Modulo" },
  { key: "avc", label: "Allegato 3" },
  { key: "doc", label: "Documento" },
];
type Lane = "unassigned" | Zone;
// widthPt/heightPt: the page's real size in PDF points, so the rebuilt page matches the original even when
// pages come from several uploaded PDFs. sourceIndex: 0-based running number across all loaded PDFs.
// srcIndex/srcPage: which loaded PDF the page came from and its 0-based position there, so the contract can be rebuilt
// from the original pages (no recompression) instead of from the rasterized copy used for thumbnails and the others.
type ContractPage = { id: string; sourceIndex: number; thumbnailUrl: string; widthPt: number; heightPt: number; srcIndex: number; srcPage: number };
type SourcePdf = { bytes: ArrayBuffer; numPages: number };
type Lanes = Record<Lane, ContractPage[]>;
const EMPTY_LANES: Lanes = { unassigned: [], con: [], all: [], mod: [], avc: [], doc: [] };

type SignaturePlacement = { pageId: string; xFrac: number; yFrac: number; wFrac: number; hFrac: number };

// Scanned contracts routinely run 15+ pages of full-page photocopy images — rendering each page
// once at this scale and re-encoding it as JPEG (rather than copying the original embedded image
// byte-for-byte) is what makes the quality slider below possible, the same idea as the mail-scan
// panel's JPEG recompression, just working from a rasterized page instead of the scanner's own JPEG.
//
// Text stays sharp only if the page is rasterized at roughly scan resolution: the old 1.4 scale was
// ~100 dpi, which softened every contract before compression even started. Target ~200 dpi (PDF
// points are 1/72 in), and trade a lower JPEG quality for it — at this size artifacts are tiny,
// so quality 0.6 reads better than 0.75 did at 100 dpi. Every rendered page is kept as a canvas so
// the slider can re-encode without re-rendering, so very long contracts scale down to stay within
// a pixel budget (~240 MB of canvas memory) instead of exhausting the browser.
const MAX_RENDER_SCALE = 2.78;
const MIN_RENDER_SCALE = 1.6;
const PIXEL_BUDGET = 60_000_000;
const DEFAULT_QUALITY = 0.6;
// The contract is stored from the original pages (nothing recompressed). Only if that file would be too big for one
// upload (the server accepts 25 MB per action) or a page cannot be copied as is, it is rebuilt from the rendered pages
// at this high JPEG quality instead.
const CONTRACT_FALLBACK_QUALITY = 0.92;
const MAX_UPLOAD_BYTES = 22 * 1024 * 1024;

function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)); }
function base64ToBytes(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}
// Size of what will be uploaded. With the "contract as original" option the contract's pages count for their share of
// the source file (an estimate: pages of a scan weigh about the same each), the others for their recompressed JPEG.
function totalAssignedMb(lanes: Lanes, contractOriginal: boolean, sources: SourcePdf[]): string {
  const zones: Lane[] = ZONES.map(z => z.key);
  const bytes = zones.reduce((sum, lane) => sum + lanes[lane].reduce((s, p) => {
    if (lane === "con" && contractOriginal) { const src = sources[p.srcIndex]; return s + (src ? src.bytes.byteLength / Math.max(src.numPages, 1) : p.thumbnailUrl.length * 0.75); }
    return s + p.thumbnailUrl.length * 0.75;
  }, 0), 0);
  return (bytes / (1024 * 1024)).toFixed(1);
}

function findPage(lanes: Lanes, id: string): { page: ContractPage; lane: Lane } | null {
  for (const lane of Object.keys(lanes) as Lane[]) {
    const page = lanes[lane].find(p => p.id === id);
    if (page) return { page, lane };
  }
  return null;
}

export function ContractProcessorPanel({ clientId, file, onClose, onUploaded, clientDocAvailable = false, checkClauses = false }: { clientId: number; file: File; onClose: () => void; onUploaded: (presenzaFile: number) => void; clientDocAvailable?: boolean; checkClauses?: boolean }) {
  const [lanes, setLanes] = useState<Lanes>(EMPTY_LANES);
  const [dragId, setDragId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState<{ text: string; color: string } | null>(null);
  const [firmaDataUrl, setFirmaDataUrl] = useState<string | null>(null);
  // Height / width of the signature image: the box on the page always keeps it, so a resized signature is never squashed or stretched.
  const [firmaAspect, setFirmaAspect] = useState(158 / 524);
  const [placementPageId, setPlacementPageId] = useState<string | null>(null);
  const [signature, setSignature] = useState<SignaturePlacement | null>(null);
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  // Contract saved from the original PDF pages (no compression); the slider then only affects the other documents.
  const [contractOriginal, setContractOriginal] = useState(true);
  const sourcesRef = useRef<SourcePdf[]>([]);
  // "Verifica clausole": compares the text of the uploaded contract with the template (sede legale only).
  const [clauseCheck, setClauseCheck] = useState<{ running: boolean; report: CheckReport | null; error: string }>({ running: false, report: null, error: "" });
  const [zoomedPageId, setZoomedPageId] = useState<string | null>(null);
  const [thumbWidth, setThumbWidth] = useState(76);
  // Pages the operator removed (a stack, so "Ripristina" brings back the most recent first).
  const [deleted, setDeleted] = useState<{ page: ContractPage; lane: Lane; index: number }[]>([]);
  const previewRef = useRef<HTMLDivElement>(null);
  // The full-resolution render of each page, kept around so the quality slider can re-encode a
  // JPEG on the fly without re-rendering the PDF (slow) every time it moves.
  const canvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  // Running page number and canvas pixels used so far, shared by the main PDF and any PDF added after it.
  const nextNumRef = useRef(0);
  const pixelsRef = useRef(0);
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getFirmaDomiciliatarioAction().then(r => setFirmaDataUrl(r.success ? r.dataUrl ?? null : null));
  }, []);
  useEffect(() => {
    if (!firmaDataUrl) return;
    const img = new Image();
    img.onload = () => { if (img.naturalWidth > 0 && img.naturalHeight > 0) setFirmaAspect(img.naturalHeight / img.naturalWidth); };
    img.src = firmaDataUrl;
  }, [firmaDataUrl]);

  // Rasterizes every page of a PDF (pdf.js) into canvases + JPEG thumbnails, numbering them after the pages
  // already loaded. Used for the uploaded contract and for any PDF the operator appends afterwards.
  async function renderPdfFile(f: File, jpegQuality: number, isCancelled: () => boolean): Promise<ContractPage[]> {
    const buffer = await f.arrayBuffer();
    const pdfjs = await loadPdfjs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
    const srcIndex = sourcesRef.current.push({ bytes: buffer, numPages: doc.numPages }) - 1;
    const firstSize = (await doc.getPage(1)).getViewport({ scale: 1 });
    const budget = Math.max(PIXEL_BUDGET - pixelsRef.current, PIXEL_BUDGET / 4);
    const renderScale = clamp(Math.sqrt(budget / (doc.numPages * firstSize.width * firstSize.height)), MIN_RENDER_SCALE, MAX_RENDER_SCALE);
    const pages: ContractPage[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      if (isCancelled()) return pages;
      const page = await doc.getPage(i);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: renderScale });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas non disponibile");
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      pixelsRef.current += canvas.width * canvas.height;
      const id = `pg-${nextNumRef.current}-${Math.random().toString(36).slice(2)}`;
      canvasesRef.current.set(id, canvas);
      pages.push({ id, sourceIndex: nextNumRef.current++, thumbnailUrl: canvas.toDataURL("image/jpeg", jpegQuality), widthPt: size.width, heightPt: size.height, srcIndex, srcPage: i - 1 });
    }
    return pages;
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setStatus(null);
      try {
        canvasesRef.current.clear();
        nextNumRef.current = 0;
        pixelsRef.current = 0;
        sourcesRef.current = [];
        const pages = await renderPdfFile(file, DEFAULT_QUALITY, () => cancelled);
        if (!cancelled) setLanes({ ...EMPTY_LANES, unassigned: pages });
      } catch (error) {
        if (!cancelled) setStatus({ text: `Impossibile leggere il PDF: ${error instanceof Error ? error.message : String(error)}`, color: "red" });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [file]);

  // Appends further PDFs (e.g. the administrator's ID sent as a second file) after the pages already loaded,
  // so everything can be sorted, signed and uploaded in one go.
  async function addPdfs(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    setAdding(true);
    try {
      let added = 0;
      for (const f of Array.from(files)) {
        setStatus({ text: `Lettura di ${f.name}...`, color: "#555" });
        const pages = await renderPdfFile(f, quality, () => false);
        setLanes(prev => ({ ...prev, unassigned: [...prev.unassigned, ...pages] }));
        added += pages.length;
      }
      setStatus({ text: `Aggiunte ${added} pagine in coda alle pagine da assegnare.`, color: "green" });
    } catch (error) {
      setStatus({ text: `Impossibile leggere il PDF: ${error instanceof Error ? error.message : String(error)}`, color: "red" });
    } finally {
      setAdding(false);
      if (addInputRef.current) addInputRef.current.value = "";
    }
  }

  async function verifyClauses() {
    const source = sourcesRef.current[0];
    if (!source) return;
    setClauseCheck({ running: true, report: null, error: "" });
    try {
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ data: new Uint8Array(source.bytes.slice(0)) }).promise;
      const text = contentText(await extractPageLines(doc as never));
      const reference = (await import("@/assets/contract/contract-reference.json")).default;
      setClauseCheck({ running: false, report: checkContract(reference as never, text), error: "" });
    } catch (error) {
      setClauseCheck({ running: false, report: null, error: error instanceof Error ? error.message : String(error) });
    }
  }

  // The administrator's document the customer uploaded from the Area Clienti, appended like any other PDF.
  async function addClientDoc() {
    setStatus({ text: "Recupero del documento caricato dal cliente...", color: "#555" });
    try { await addPdfs([await fetchClientUpload(clientId, "clidoc")]); }
    catch (error) { setStatus({ text: `Documento del cliente non disponibile: ${error instanceof Error ? error.message : String(error)}`, color: "red" }); }
  }

  // The placement preview sits below all the lanes: bring it into view when a page is picked for the signature.
  useEffect(() => {
    if (placementPageId) previewRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [placementPageId]);

  function movePage(id: string, targetLane: Lane, targetIndex: number) {
    setLanes(prev => {
      const next: Lanes = { unassigned: [...prev.unassigned], con: [...prev.con], all: [...prev.all], mod: [...prev.mod], avc: [...prev.avc], doc: [...prev.doc] };
      let moving: ContractPage | undefined;
      (Object.keys(next) as Lane[]).forEach(lane => {
        const idx = next[lane].findIndex(p => p.id === id);
        if (idx !== -1) [moving] = next[lane].splice(idx, 1);
      });
      if (!moving) return prev;
      next[targetLane].splice(clamp(targetIndex, 0, next[targetLane].length), 0, moving);
      return next;
    });
  }

  function handleDrop(lane: Lane, index: number) {
    if (dragId) movePage(dragId, lane, index);
    setDragId(null);
  }

  // Re-encodes every page's JPEG at the new quality from its already-rendered canvas (cheap: no
  // PDF re-rendering) so the thumbnails and the MB total both reflect the slider immediately.
  function applyQuality(next: number) {
    setQuality(next);
    setLanes(prev => {
      const recompress = (list: ContractPage[]) => list.map(p => {
        const canvas = canvasesRef.current.get(p.id);
        return canvas ? { ...p, thumbnailUrl: canvas.toDataURL("image/jpeg", next) } : p;
      });
      return { unassigned: recompress(prev.unassigned), con: recompress(prev.con), all: recompress(prev.all), mod: recompress(prev.mod), avc: recompress(prev.avc), doc: recompress(prev.doc) };
    });
  }

  // Removing a page only drops it from the work in progress — the uploaded PDF is untouched. Its canvas
  // stays in canvasesRef so a mistaken click can be undone.
  function deletePage(id: string) {
    const found = findPage(lanes, id);
    if (!found) return;
    if (!confirm(`Eliminare la pagina ${found.page.sourceIndex + 1}? Potrai annullare con “Ripristina pagina eliminata”.`)) return;
    const index = lanes[found.lane].findIndex(p => p.id === id);
    setLanes(prev => ({ ...prev, [found.lane]: prev[found.lane].filter(p => p.id !== id) }));
    setDeleted(d => [...d, { page: found.page, lane: found.lane, index }]);
    if (signature?.pageId === id) setSignature(null);
    if (placementPageId === id) setPlacementPageId(null);
    if (zoomedPageId === id) setZoomedPageId(null);
  }

  function restoreDeleted() {
    const last = deleted[deleted.length - 1];
    if (!last) return;
    setDeleted(d => d.slice(0, -1));
    const canvas = canvasesRef.current.get(last.page.id);
    const page = canvas ? { ...last.page, thumbnailUrl: canvas.toDataURL("image/jpeg", quality) } : last.page;
    setLanes(prev => {
      const list = [...prev[last.lane]];
      list.splice(clamp(last.index, 0, list.length), 0, page);
      return { ...prev, [last.lane]: list };
    });
  }

  function openPlacement(pageId: string) {
    if (!firmaDataUrl) { setStatus({ text: "Nessuna firma configurata: caricala in Configurazione Web.", color: "red" }); return; }
    setPlacementPageId(pageId);
    if (!signature || signature.pageId !== pageId) {
      // Sensible starting box: centered horizontally, a bit above vertical middle, sized to a
      // plausible signature-line width — the operator drags/resizes it onto the real line anyway.
      setSignature({ pageId, xFrac: 0.25, yFrac: 0.45, wFrac: 0.35, hFrac: 0.35 * (595 / 842) * firmaAspect }); // A4 page; corrected to the real page once shown (fitSignatureHeight)
    }
  }

  function dragSignature(e: React.MouseEvent) {
    e.preventDefault();
    const container = previewRef.current;
    if (!container || !signature) return;
    const rect = container.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    const startXFrac = signature.xFrac, startYFrac = signature.yFrac;
    function onMove(ev: MouseEvent) {
      setSignature(s => {
        if (!s) return s;
        const xFrac = clamp(startXFrac + (ev.clientX - startX) / rect.width, 0, 1 - s.wFrac);
        const yFrac = clamp(startYFrac + (ev.clientY - startY) / rect.height, 0, 1 - s.hFrac);
        return { ...s, xFrac, yFrac };
      });
    }
    function onUp() { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function resizeSignature(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const container = previewRef.current;
    if (!container || !signature) return;
    const rect = container.getBoundingClientRect();
    const startX = e.clientX;
    const startW = signature.wFrac;
    // Width/height of the box in page fractions are tied by the signature's own proportions and the page's shape.
    const hPerW = (rect.width / rect.height) * firmaAspect;
    function onMove(ev: MouseEvent) {
      setSignature(s => {
        if (!s) return s;
        const maxW = Math.min(1 - s.xFrac, (1 - s.yFrac) / hPerW);
        const wFrac = clamp(startW + (ev.clientX - startX) / rect.width, Math.min(0.05, maxW), maxW);
        return { ...s, wFrac, hFrac: wFrac * hPerW };
      });
    }
    function onUp() { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // Makes the box height match the signature's proportions on the page as actually shown (the start value assumes A4).
  function fitSignatureHeight() {
    const rect = previewRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 50 || rect.height < 50) return;
    const hPerW = (rect.width / rect.height) * firmaAspect;
    setSignature(s => {
      if (!s) return s;
      const wFrac = Math.min(s.wFrac, (1 - s.yFrac) / hPerW, 1 - s.xFrac);
      return Math.abs(s.hFrac - wFrac * hPerW) < 1e-4 && wFrac === s.wFrac ? s : { ...s, wFrac, hFrac: wFrac * hPerW };
    });
  }

  // Fine positioning of the signature with the arrow keys (1 px per press, 10 px with Shift), in addition to
  // dragging. Ignored while typing in a field or moving a slider, which use the arrows themselves.
  const signatureOpen = !!(signature && placementPageId && signature.pageId === placementPageId);
  useEffect(() => {
    if (!signatureOpen) return;
    function onKey(e: KeyboardEvent) {
      const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!dx && !dy) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const rect = previewRef.current?.getBoundingClientRect();
      if (!rect || !rect.width || !rect.height) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      setSignature(s => s && ({
        ...s,
        xFrac: clamp(s.xFrac + (dx * step) / rect.width, 0, 1 - s.wFrac),
        yFrac: clamp(s.yFrac + (dy * step) / rect.height, 0, 1 - s.hFrac),
      }));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [signatureOpen]);
  useEffect(() => {
    if (!signatureOpen) return;
    const frame = requestAnimationFrame(fitSignatureHeight);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the preview opens or the signature image proportions become known
  }, [signatureOpen, firmaAspect, placementPageId]);

  function requestClose() {
    const hasWork = ZONES.some(z => lanes[z.key].length > 0);
    if (hasWork && !confirm("Chiudere senza caricare? Il lavoro di riordino/firma andrà perso.")) return;
    onClose();
  }

  // Rebuilds a document from the rendered pages as JPEG (the page keeps its real size in points).
  async function rebuildFromRenders(zonePages: ContractPage[], jpegQuality: number): Promise<PDFDocument> {
    const outDoc = await PDFDocument.create();
    for (const p of zonePages) {
      const { widthPt: width, heightPt: height } = p;
      const canvas = canvasesRef.current.get(p.id);
      if (!canvas) throw new Error("Pagina non renderizzata correttamente, riprova a caricare il PDF");
      const image = await outDoc.embedJpg(base64ToBytes(canvas.toDataURL("image/jpeg", jpegQuality).split(",")[1]));
      const page = outDoc.addPage([width, height]);
      page.drawImage(image, { x: 0, y: 0, width, height });
    }
    return outDoc;
  }

  // Copies the pages as they are in the source PDFs, in the order they were assigned: no rendering, no recompression,
  // text stays vector and scans keep their own image. Returns null when a page cannot be copied faithfully (rotated,
  // or a crop box different from the media box: the signature position would no longer match), so the caller falls back.
  async function copyOriginalPages(zonePages: ContractPage[]): Promise<PDFDocument | null> {
    try {
      const loaded = new Map<number, PDFDocument>();
      const docFor = async (index: number) => {
        let doc = loaded.get(index);
        if (!doc) { doc = await PDFDocument.load(sourcesRef.current[index].bytes, { ignoreEncryption: true }); loaded.set(index, doc); }
        return doc;
      };
      for (const p of zonePages) {
        const page = (await docFor(p.srcIndex)).getPage(p.srcPage);
        const media = page.getMediaBox(); const crop = page.getCropBox();
        if (page.getRotation().angle % 360 !== 0 || media.x !== 0 || media.y !== 0 || crop.x !== media.x || crop.y !== media.y || crop.width !== media.width || crop.height !== media.height) return null;
      }
      const outDoc = await PDFDocument.create();
      let i = 0;
      while (i < zonePages.length) {
        let j = i; // a run of consecutive pages of the same source is copied in one go
        while (j + 1 < zonePages.length && zonePages[j + 1].srcIndex === zonePages[i].srcIndex) j++;
        const copied = await outDoc.copyPages(await docFor(zonePages[i].srcIndex), zonePages.slice(i, j + 1).map(p => p.srcPage));
        copied.forEach(pg => outDoc.addPage(pg));
        i = j + 1;
      }
      return outDoc;
    } catch {
      return null;
    }
  }

  async function processAndUpload() {
    const nonEmptyZones = ZONES.filter(z => lanes[z.key].length > 0);
    if (!nonEmptyZones.length) { setStatus({ text: "Assegna almeno una pagina a un tipo di documento.", color: "red" }); return; }
    setProcessing(true);
    setStatus({ text: "Elaborazione...", color: "#555" });
    try {
      const firmaBytes = signature && firmaDataUrl ? base64ToBytes(firmaDataUrl.split(",")[1]) : null;
      const notes: string[] = [];
      for (const zone of nonEmptyZones) {
        const zonePages = lanes[zone.key];
        // The contract keeps its original pages (no recompression); everything else is rebuilt from the rendered
        // pages at the slider's quality. Without the option, or when the original cannot be used, the contract is
        // rebuilt like the others but at a high fixed quality.
        let outDoc: PDFDocument | null = null;
        if (zone.key === "con" && contractOriginal) {
          outDoc = await copyOriginalPages(zonePages);
          if (outDoc && (await outDoc.save()).byteLength > MAX_UPLOAD_BYTES) { outDoc = null; notes.push("Il contratto originale supera il limite di caricamento: salvato a qualità alta (92%)."); }
          else if (!outDoc) notes.push("Alcune pagine del contratto non si possono copiare così come sono: salvato a qualità alta (92%).");
        }
        if (!outDoc) outDoc = await rebuildFromRenders(zonePages, zone.key === "con" ? CONTRACT_FALLBACK_QUALITY : quality);
        const sigIndex = signature ? zonePages.findIndex(p => p.id === signature.pageId) : -1;
        if (sigIndex !== -1 && signature && firmaBytes) {
          const page = outDoc.getPage(sigIndex);
          const { width, height } = page.getSize();
          const image = await outDoc.embedPng(firmaBytes);
          const w = signature.wFrac * width;
          const h = w * image.height / image.width; // always the signature's own proportions
          const x = signature.xFrac * width;
          const y = height - signature.yFrac * height - h;
          page.drawImage(image, { x, y, width: w, height: h });
        }
        setStatus({ text: `Caricamento ${zone.label}...`, color: "#555" });
        const bytes = await outDoc.save();
        if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error(`${zone.label}: il file è troppo grande (${(bytes.byteLength / 1048576).toFixed(1)} MB, massimo ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB): alza la compressione.`);
        const blob = new File([new Uint8Array(bytes)], `${zone.key}.pdf`, { type: "application/pdf" });
        const result = await uploadDomDocumentAction(clientId, zone.key, blob);
        if (!result.success) throw new Error(`${zone.label}: ${result.message || "errore durante il caricamento"}`);
        if (result.presenzaFile !== undefined) onUploaded(result.presenzaFile);
      }
      setStatus({ text: `Tutti i documenti sono stati caricati.${notes.length ? ` ${notes.join(" ")}` : ""}`, color: "green" });
      setTimeout(onClose, notes.length ? 6000 : 1200);
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : "Errore durante l'elaborazione", color: "red" });
    } finally {
      setProcessing(false);
    }
  }

  const placement = placementPageId ? findPage(lanes, placementPageId) : null;
  const zoomed = zoomedPageId ? findPage(lanes, zoomedPageId) : null;

  function thumb(page: ContractPage, lane: Lane, index: number) {
    return (
      <div
        key={page.id}
        className="contract-proc-thumb"
        style={{ width: thumbWidth }}
        draggable
        onDragStart={() => setDragId(page.id)}
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.stopPropagation(); handleDrop(lane, index); }}
        title="Trascina per riordinare o spostare, clicca per ingrandire"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- transient canvas-rendered data URL */}
        <img src={page.thumbnailUrl} alt="Pagina" style={{ height: Math.round(thumbWidth * (100 / 76)) }} onClick={() => setZoomedPageId(page.id)} />
        <span className="contract-proc-thumb-num">{page.sourceIndex + 1}</span>
        <button type="button" className="contract-proc-thumb-sig-btn" title="Posiziona qui la firma" onClick={e => { e.stopPropagation(); openPlacement(page.id); }}>
          <PenLine size={12} />
        </button>
        <button type="button" className="contract-proc-thumb-del-btn" title="Elimina questa pagina" aria-label={`Elimina pagina ${page.sourceIndex + 1}`} onClick={e => { e.stopPropagation(); deletePage(page.id); }}>
          <Trash2 size={12} />
        </button>
        {signature?.pageId === page.id && <span className="contract-proc-thumb-sig" title="Firma posizionata qui">✒</span>}
      </div>
    );
  }

  return (
    <div className="scan-bridge-overlay">
      <div className="scan-bridge-box" style={{ maxWidth: 1180 }} onClick={e => e.stopPropagation()}>
        <div className="scan-bridge-header">
          <div className="scan-bridge-brand">
            <img src="/LogoFull_trasp.svg" alt="Roma Office Sharing" />
          </div>
          <div className="scan-bridge-company">Carica Contratto e processa</div>
          <button type="button" className="scan-bridge-close" aria-label="Chiudi" onClick={requestClose}>×</button>
        </div>

        <div className="scan-bridge-body">
          {loading && <p style={{ fontSize: 13, color: "#666" }}>Lettura del PDF in corso...</p>}

          {!loading && (
            <>
              <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
                Trascina le pagine (in qualunque ordine siano state scansionate) nelle caselle giuste. Il numero sulla miniatura è la pagina originale nel PDF caricato. Clicca su una pagina per ingrandirla, sull&apos;icona ✎ per posizionarci la firma del domiciliatario, o sul cestino per eliminare la pagina (con conferma). Se hai altri PDF da unire (ad esempio il documento dell&apos;amministratore) usa “Aggiungi PDF in coda”.
              </p>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-end", marginBottom: 12 }}>
                <div className="gestione-field" style={{ maxWidth: 340, marginBottom: 0 }}>
                  <label>{contractOriginal ? "Compressione altri documenti" : "Compressione"} {Math.round(quality * 100)}% · {totalAssignedMb(lanes, contractOriginal, sourcesRef.current)} MB assegnati</label>
                  <input type="range" min={0.3} max={0.95} step={0.05} value={quality} onChange={e => applyQuality(Number(e.target.value))} />
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#232f3e", margin: "6px 0 0" }} title="Il contratto viene salvato con le pagine originali del PDF, senza ricompressione; la compressione si applica solo agli altri documenti. Se il file supera il limite di caricamento viene salvato a qualità alta.">
                    <input type="checkbox" checked={contractOriginal} onChange={e => setContractOriginal(e.target.checked)} style={{ width: "auto" }} />
                    Contratto senza compressione
                  </label>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#232f3e", marginBottom: 4 }}>Dimensione miniature</label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="gestione-btn gestione-btn-outline" style={{ padding: "2px 12px" }} disabled={thumbWidth <= 60} onClick={() => setThumbWidth(w => Math.max(60, w - 20))}>−</button>
                    <button type="button" className="gestione-btn gestione-btn-outline" style={{ padding: "2px 12px" }} disabled={thumbWidth >= 180} onClick={() => setThumbWidth(w => Math.min(180, w + 20))}>+</button>
                  </div>
                </div>
                <div>
                  <input ref={addInputRef} type="file" accept="application/pdf" multiple hidden onChange={e => addPdfs(e.target.files)} />
                  <button type="button" className="gestione-btn gestione-btn-outline" disabled={adding || processing} onClick={() => addInputRef.current?.click()}>
                    {adding ? "Lettura in corso..." : "Aggiungi PDF in coda"}
                  </button>
                  {checkClauses && (
                    <button type="button" className="gestione-btn gestione-btn-outline" style={{ marginLeft: 6 }} disabled={loading || processing || clauseCheck.running} onClick={verifyClauses} title="Confronta le clausole del contratto caricato con quelle del nostro modello e segnala le differenze">
                      {clauseCheck.running ? "Verifica in corso..." : "Verifica clausole"}
                    </button>
                  )}
                  {clientDocAvailable && (
                    <button type="button" className="gestione-btn gestione-btn-outline" style={{ marginLeft: 6 }} disabled={adding || processing || loading} onClick={addClientDoc} title="Documento dell'amministratore caricato dal cliente nell'Area Clienti">
                      Aggiungi il documento amministratore del cliente
                    </button>
                  )}
                </div>
                {deleted.length > 0 && (
                  <button type="button" className="gestione-btn gestione-btn-outline" style={{ display: "inline-flex", alignItems: "center", gap: 6 }} onClick={restoreDeleted}>
                    <Undo2 size={14} /> Ripristina pagina eliminata ({deleted.length})
                  </button>
                )}
              </div>

              {(clauseCheck.report || clauseCheck.error) && (
                <div style={{ border: "1px solid #dde1e6", borderRadius: 6, padding: 12, margin: "10px 0", background: "#fff", fontSize: 13 }}>
                  {clauseCheck.error && <div style={{ color: "red" }}>Verifica non riuscita: {clauseCheck.error}</div>}
                  {clauseCheck.report?.noText && <div style={{ color: "#8a5a00", fontWeight: 600 }}>Questo PDF non contiene testo selezionabile (probabilmente è una scansione): le clausole non si possono confrontare. Controllale a vista, oppure chiedi il PDF esportato direttamente da Word.</div>}
                  {clauseCheck.report && !clauseCheck.report.noText && (() => {
                    const r = clauseCheck.report;
                    const label = `${r.template.startsWith("aggiuntiva") ? "modello “aggiuntiva”" : "modello standard"}${r.template.endsWith("Precedente") ? " precedente (in uso fino a dicembre 2026)" : ""}`;
                    return (
                      <>
                        <div style={{ fontWeight: 700, color: r.findings.length ? "#b02a37" : "#176b43" }}>
                          {r.findings.length
                            ? `Trovate ${r.findings.length + r.truncated} differenze rispetto al ${label} (${r.ok} blocchi su ${r.total} identici)`
                            : `Clausole identiche al ${label}: ${r.ok} blocchi di testo verificati su ${r.total}`}
                        </div>
                        <div style={{ color: "#666", margin: "2px 0 8px" }}>Confrontati tutti i punti del contratto e l’accettazione ex art. 1341. Non sono controllati i dati delle parti, i canoni (punto 9), la decorrenza e la durata (punto 10), le firme e gli allegati.</div>
                        {r.findings.map((f, i) => (
                          <div key={i} style={{ borderTop: "1px solid #eee", padding: "8px 0" }}>
                            <div style={{ fontWeight: 700 }}>
                              {f.section}{f.label ? ` — punto ${f.label}` : ""}{" "}
                              <span style={{ fontWeight: 600, color: f.kind === "inserted" ? "#8a5a00" : "#b02a37" }}>
                                ({f.kind === "changed" ? "testo modificato" : f.kind === "missing" ? "testo mancante" : "testo aggiunto"})
                              </span>
                            </div>
                            <div style={{ lineHeight: 1.55, marginTop: 3 }}>
                              {f.kind === "missing"
                                ? <span style={{ color: "#b02a37", textDecoration: "line-through" }}>{f.reference}</span>
                                : compactDiff(f.diff).map((d, j) => (
                                  <span key={j} style={d.kind === "del" ? { color: "#b02a37", textDecoration: "line-through" } : d.kind === "add" ? { color: "#176b43", background: "#e2f4ea", fontWeight: 600 } : { color: "#777" }}>{d.text}{" "}</span>
                                ))}
                            </div>
                          </div>
                        ))}
                        {r.truncated > 0 && <div style={{ color: "#666" }}>…e altre {r.truncated} differenze non mostrate.</div>}
                        {r.findings.length > 0 && <div style={{ color: "#666", marginTop: 6 }}>Legenda: <span style={{ color: "#b02a37", textDecoration: "line-through" }}>testo del nostro modello assente</span> · <span style={{ color: "#176b43", background: "#e2f4ea" }}>testo presente nel PDF del cliente e non nel modello</span>.</div>}
                      </>
                    );
                  })()}
                </div>
              )}

              <div className="contract-proc-lane" onDragOver={e => e.preventDefault()} onDrop={() => handleDrop("unassigned", lanes.unassigned.length)}>
                <div className="contract-proc-lane-title">Pagine da assegnare ({lanes.unassigned.length})</div>
                <div className="contract-proc-thumbs">
                  {lanes.unassigned.map((p, i) => thumb(p, "unassigned", i))}
                  {lanes.unassigned.length === 0 && <span className="contract-proc-empty">Tutte le pagine sono state assegnate</span>}
                </div>
              </div>

              <div className="contract-proc-zones">
                {ZONES.map(zone => (
                  <div key={zone.key} className="contract-proc-lane" onDragOver={e => e.preventDefault()} onDrop={() => handleDrop(zone.key, lanes[zone.key].length)}>
                    <div className="contract-proc-lane-title">{zone.label} ({lanes[zone.key].length})</div>
                    <div className="contract-proc-thumbs">
                      {lanes[zone.key].map((p, i) => thumb(p, zone.key, i))}
                      {lanes[zone.key].length === 0 && <span className="contract-proc-empty">Trascina qui</span>}
                    </div>
                  </div>
                ))}
              </div>

              {placement && (
                <div className="contract-proc-placement">
                  <div className="contract-proc-lane-title">
                    Posiziona la firma — trascina per spostarla (oppure usa le frecce ↑ ↓ ← →, con Maiusc a passi più grandi), usa la maniglia in basso a destra per ridimensionarla (le proporzioni della firma restano sempre quelle originali)
                    <button type="button" className="gestione-btn gestione-btn-outline" style={{ marginLeft: 10, fontSize: 11, padding: "2px 8px" }} onClick={() => { setSignature(null); setPlacementPageId(null); }}>Rimuovi firma da questa pagina</button>
                    <button type="button" className="gestione-btn gestione-btn-outline" style={{ marginLeft: 6, fontSize: 11, padding: "2px 8px" }} onClick={() => setPlacementPageId(null)}>Chiudi anteprima</button>
                  </div>
                  <div ref={previewRef} className="contract-proc-preview">
                    {/* eslint-disable-next-line @next/next/no-img-element -- transient canvas-rendered data URL */}
                    <img src={placement.page.thumbnailUrl} alt="Pagina selezionata" className="contract-proc-preview-page" draggable={false} onLoad={fitSignatureHeight} />
                    {signature && signature.pageId === placementPageId && firmaDataUrl && (
                      <div
                        className="contract-proc-sig-box"
                        style={{ left: `${signature.xFrac * 100}%`, top: `${signature.yFrac * 100}%`, width: `${signature.wFrac * 100}%`, height: `${signature.hFrac * 100}%` }}
                        onMouseDown={dragSignature}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- transient data: URL fetched from an authenticated action, not a static asset */}
                        <img src={firmaDataUrl} alt="Firma" draggable={false} />
                        <div className="contract-proc-sig-handle" onMouseDown={resizeSignature} />
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14 }}>
                <button type="button" className="gestione-btn gestione-btn-blue" disabled={processing || adding} onClick={processAndUpload}>{processing ? "Elaborazione..." : "Elabora e carica"}</button>
                {status && <span style={{ fontSize: 12, color: status.color }}>{status.text}</span>}
              </div>
            </>
          )}
        </div>
      </div>

      {zoomed && (
        <div className="scan-bridge-zoom-overlay" onClick={() => setZoomedPageId(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- transient canvas-rendered data URL */}
          <img src={zoomed.page.thumbnailUrl} alt="Pagina ingrandita" />
          <button type="button" className="scan-bridge-zoom-close" aria-label="Chiudi anteprima" onClick={() => setZoomedPageId(null)}>×</button>
        </div>
      )}
    </div>
  );
}
