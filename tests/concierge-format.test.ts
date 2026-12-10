import test from "node:test";
import assert from "node:assert/strict";
import { parseChatText } from "@/lib/concierge-format";
import { isAllowedHref } from "@/lib/concierge-links";
import { contact } from "@/lib/site";

test("only the site's own pages, the office phone/email and its WhatsApp are linkable", () => {
  for (const ok of ["/tariffe.html", "/en/pricing.html", "/attiva.html?service=legal_unit", "/richiesta-domiciliazione.html?service=postal", "/en/domiciliation-request.html?service=legal_unit", "/contatti.html#form", "/", "/en", `tel:${contact.phoneHref}`, `mailto:${contact.email}`, `https://wa.me/${contact.phoneHref.replace(/\D/g, "")}?text=Ciao`]) assert.equal(isAllowedHref(ok), true, ok);
  for (const bad of ["https://evil.example/x", "//evil.example", "javascript:alert(1)", "/gestione-contabilita-x9k2m7", "/area-clienti.html/../x", "/404.html", "tel:+390000000000", "mailto:other@example.com", "data:text/html,x"]) assert.equal(isAllowedHref(bad), false, bad);
});

test("bold, lists and allowed links are parsed; disallowed links keep only their text", () => {
  const blocks = parseChatText("Ciao **mondo**.\n- uno [Tariffe](/tariffe.html)\n- due\n\nFine [x](https://evil.example)");
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].kind, "p");
  assert.equal(blocks[1].kind, "ul");
  if (blocks[1].kind === "ul") {
    assert.equal(blocks[1].items.length, 2);
    assert.deepEqual(blocks[1].items[0][1], { kind: "link", text: "Tariffe", href: "/tariffe.html" });
  }
  if (blocks[2].kind === "p") assert.deepEqual(blocks[2].lines[0], [{ kind: "text", text: "Fine " }, { kind: "text", text: "x" }]);
});

test("HTML in the model's text stays plain text", () => {
  const blocks = parseChatText("<img src=x onerror=alert(1)> <b>x</b>");
  assert.equal(blocks.length, 1);
  if (blocks[0].kind === "p") assert.deepEqual(blocks[0].lines[0], [{ kind: "text", text: "<img src=x onerror=alert(1)> <b>x</b>" }]);
});
