import { contact, routeMap } from "./site";

// Where the chat assistant is allowed to send visitors. Shared by the server (prompt) and the widget (renders only
// links that pass isAllowedHref, whatever the model wrote). Pure module: no server-only imports.
const NOT_LINKABLE = new Set(["404.html", "en/404.html", "index.html", "en/index.html", "richiesta-domiciliazione.html", "en/domiciliation-request.html"]);

export const ALLOWED_PATHS: ReadonlySet<string> = new Set([
  "/", "/en",
  ...Object.entries(routeMap).flatMap(([it, en]) => [`/${it}`, `/${en}`]).filter(p => !NOT_LINKABLE.has(p.slice(1))),
]);

const WHATSAPP = `https://wa.me/${contact.phoneHref.replace(/\D/g, "")}`;

/** Internal path (optionally with ?query / #hash), the office's tel:/mailto:, or its WhatsApp link. Nothing else. */
export function isAllowedHref(href: string): boolean {
  if (href === `tel:${contact.phoneHref}` || href === `mailto:${contact.email}`) return true;
  if (href === WHATSAPP || href.startsWith(`${WHATSAPP}?`)) return true;
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  const path = href.split(/[?#]/)[0];
  return ALLOWED_PATHS.has(path);
}

export function pageListForPrompt(): string {
  const rows = Object.entries(routeMap)
    .filter(([it, en]) => !NOT_LINKABLE.has(it) && !NOT_LINKABLE.has(en))
    .map(([it, en]) => `- /${it} (inglese: /${en})`);
  return ["PAGINE DEL SITO (per i link)", "- / (inglese: /en)", ...rows].join("\n");
}
