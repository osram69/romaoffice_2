import assert from "node:assert/strict";
import test from "node:test";
import { emailSignatureHtml, emailSignatureText, SIGNATURE_CID, signatureAttachment, withSignature } from "../src/lib/email-signature";

test("the signature is the company's PNG, inline, with the contacts as alt text and as plain text", () => {
  const html = emailSignatureHtml();
  assert.ok(html.includes(`<img src="cid:${SIGNATURE_CID}"`));
  for (const part of ["Sede Operativa", "Via XX Settembre, 118", "00187 - Roma", "Tel. 06 21.11.6268", "info@romaofficesharing.it", "www.romaofficesharing.it"]) {
    assert.ok(html.includes(part), `alt text: ${part}`);
    assert.ok(emailSignatureText.includes(part), `plain text: ${part}`);
  }
});

test("the attachment the cid points to is a real inline PNG of 200x150", () => {
  const attachment = signatureAttachment();
  assert.equal(attachment.cid, SIGNATURE_CID);
  assert.equal(attachment.contentDisposition, "inline");
  assert.equal(attachment.content.subarray(1, 4).toString("latin1"), "PNG");
  assert.equal(attachment.content.readUInt32BE(16), 200);
  assert.equal(attachment.content.readUInt32BE(20), 150);
});

test("it goes at the end of the body, or after the text when there is no body tag", () => {
  const withBody = withSignature("<html><body><p>Ciao</p></body></html>", "Ciao");
  assert.ok(withBody.html.indexOf("Ciao") < withBody.html.indexOf("cid:") && withBody.html.indexOf("cid:") < withBody.html.indexOf("</body>"));
  assert.equal((withBody.html.match(/<\/body>/g) ?? []).length, 1);
  const bare = withSignature("<p>Ciao</p>", "Ciao\n\n");
  assert.ok(bare.html.startsWith("<p>Ciao</p>") && bare.html.includes("cid:"));
  assert.match(bare.text, /^Ciao\n\n--\nRoma Office Sharing/);
});
