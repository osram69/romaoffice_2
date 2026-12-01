import { EMAIL_SIGNATURE_HEIGHT, EMAIL_SIGNATURE_PNG, EMAIL_SIGNATURE_WIDTH } from "./email-signature-image";

// Signature added at the end of the emails the site sends (PEC included): the company's own PNG (logo, operating office and
// contacts). It travels inside the message as an inline image (cid), so it shows even where remote images are blocked, and the
// alt text carries the same contacts as text. The plain-text version of the email gets the contacts as text.
export const SIGNATURE_CID = "firma-roma-office-sharing@romaofficesharing.it";

const CONTACTS_TEXT = ["Roma Office Sharing - Uffici arredati", "Sede Operativa", "Via XX Settembre, 118", "00187 - Roma", "Tel. 06 21.11.6268", "info@romaofficesharing.it", "www.romaofficesharing.it"];

export function emailSignatureHtml(): string {
  const alt = CONTACTS_TEXT.join(" - ");
  return `<div style="margin:22px 0 0"><img src="cid:${SIGNATURE_CID}" width="${EMAIL_SIGNATURE_WIDTH}" height="${EMAIL_SIGNATURE_HEIGHT}" alt="${alt}" style="display:block;border:0;width:${EMAIL_SIGNATURE_WIDTH}px;height:${EMAIL_SIGNATURE_HEIGHT}px;max-width:100%;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#555555"></div>`;
}

export const emailSignatureText = ["--", ...CONTACTS_TEXT].join("\n");

/** The inline image the signature's cid points to, in the shape the mailer attaches. */
export function signatureAttachment() {
  return { filename: "firma.png", content: Buffer.from(EMAIL_SIGNATURE_PNG, "base64"), contentType: "image/png", cid: SIGNATURE_CID, contentDisposition: "inline" as const };
}

/** Puts the signature at the end of an HTML email (before </body> when there is one) and of its plain-text version. */
export function withSignature(html: string, text: string): { html: string; text: string } {
  const block = emailSignatureHtml();
  const at = html.toLowerCase().lastIndexOf("</body>");
  return {
    html: at >= 0 ? `${html.slice(0, at)}${block}\n${html.slice(at)}` : `${html}\n${block}`,
    text: `${text.replace(/\s+$/, "")}\n\n${emailSignatureText}`,
  };
}
