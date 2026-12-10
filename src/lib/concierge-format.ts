import { isAllowedHref } from "./concierge-links";

// The chat shows the model's text as React nodes, never as HTML. This turns it into a tiny tree: paragraphs, bullet
// lists, **bold** and [text](link). A link is kept only if isAllowedHref accepts it; otherwise only its text is shown.
export type Inline = { kind: "text"; text: string } | { kind: "bold"; text: string } | { kind: "link"; text: string; href: string };
export type Block = { kind: "p"; lines: Inline[][] } | { kind: "ul"; items: Inline[][] };

const TOKEN = /\*\*([^*\n]+)\*\*|\[([^\]\n]{1,200})\]\(([^)\s]{1,300})\)/g;

export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    const index = m.index ?? 0;
    if (index > last) out.push({ kind: "text", text: line.slice(last, index) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    else if (isAllowedHref(m[3])) out.push({ kind: "link", text: m[2], href: m[3] });
    else out.push({ kind: "text", text: m[2] });
    last = index + m[0].length;
  }
  if (last < line.length) out.push({ kind: "text", text: line.slice(last) });
  return out;
}

export function parseChatText(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const item = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (item) {
      const last = blocks[blocks.length - 1];
      if (last?.kind === "ul") last.items.push(parseInline(item[1]));
      else blocks.push({ kind: "ul", items: [parseInline(item[1])] });
    } else if (!line.trim()) {
      blocks.push({ kind: "p", lines: [] });
    } else {
      const last = blocks[blocks.length - 1];
      // A blank line leaves an empty paragraph behind, so the next text starts a new one.
      if (last?.kind === "p") last.lines.push(parseInline(line.trim()));
      else blocks.push({ kind: "p", lines: [parseInline(line.trim())] });
    }
  }
  return blocks.filter(b => (b.kind === "ul" ? b.items.length : b.lines.length));
}
