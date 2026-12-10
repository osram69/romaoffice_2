import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, otpVerifications } from "@/db/schema";
import { getCatalog } from "@/lib/catalog";
import { quote } from "@/lib/pricing";
import { findUsableDiscount } from "@/lib/discount-code-db";
import { termsText } from "@/lib/offer-terms";
import { requestSchema } from "@/lib/request";
import { companyNameTaken } from "@/lib/company-name";
import { verifyParentCompany } from "@/lib/parent-company-db";
import type { ParentCheck } from "@/lib/parent-company";
import { ORDER_COOKIE, ownedOrder } from "@/lib/order-access";
import { CustomerError, digest, token, json, limit, protectMutation } from "@/lib/customer-auth";

export async function POST(req: NextRequest) {
  try {
    protectMutation(req); const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) return json({ error: "invalid-data", fields: parsed.error.issues.map(i => String(i.path[0])) }, 400);
    const data = parsed.data;
    // Two companies with the same name at one address: acts arriving here could not be told apart.
    if (await companyNameTaken(data.companyName)) return json({ error: "company-name-taken" }, 409);
    const catalog = await getCatalog(); const product = catalog[data.service];
    if (data.catalogVersion !== product.version || data.termsVersion !== product.version) return json({ error: "prices-changed", catalog }, 409);
    // /api/domiciliation-request is only ever called from ActivationFlow's self-service online
    // flow, so the online-activation discount (if enabled) always applies here.
    // A discount code is checked again here (dates, switch, service): the price shown in the browser is only a preview.
    const discountCode = data.discountCode ? await findUsableDiscount(data.discountCode, data.service) : null;
    if (data.discountCode && !discountCode) return json({ error: "discount-code-invalid" }, 422);
    const priced = quote(product, { ...data, onlineActivation: true, discountCode }); if (!priced) return json({ error: "invalid-duration-or-addons" }, 400);
    // A discount for an additional domiciliation needs a real capofila: the claim is checked against the companies
    // domiciled with us. A failed check never says which part was wrong (name, referente, or no such client), and
    // attempts are limited, so the form cannot be used to find out who our clients are.
    let parentCheck: ParentCheck | undefined;
    if (data.additionalDomiciliation && priced.additionalDomiciliationEligible) {
      await limit(`parent-check:${data.email}`, 6, 3600); await limit("parent-check:all", 200, 3600);
      parentCheck = await verifyParentCompany({ companyName: data.parentCompanyName, contactName: data.parentContactSame ? data.representativeName : data.parentContactName, contactFirstName: data.parentContactSame ? data.representativeFirstName : data.parentContactFirstName, contactLastName: data.parentContactSame ? data.representativeLastName : data.parentContactLastName, buyerEmail: data.email, buyerPhone: data.phone });
      if (parentCheck.status === "rejected") { console.warn("Additional domiciliation: capofila not verified"); return json({ error: "parent-not-verified" }, 422); }
    }
    const publicId = data.orderId || randomUUID(); const now = new Date();
    if (data.orderId) {
      const old = await ownedOrder(req, data.orderId); if (old.status !== "pending") return json({ error: "already-submitted" }, 409);
    } else await limit(`order-email:${data.email}`, 10, 900);
    const raw = data.orderId ? req.cookies.get(ORDER_COOKIE)!.value : token();
    const values = {
      email: data.email, phone: data.phone, service: data.service, durationMonths: data.months, amountCents: priced.totalCents,
      formData: data, quoteData: { product, quote: priced, createdAt: now.toISOString(), ...(parentCheck ? { parentCheck } : {}) }, accessTokenHash: digest(raw),
      termsVersion: product.version, termsAcceptedAt: data.termsAccepted ? now : null, termsText: termsText(product, data.lang, data.addressType), updatedAt: now,
    };
    await db.transaction(async tx => {
      if (data.orderId) {
        const updated = await tx.update(orders).set(values).where(and(eq(orders.publicId, publicId), eq(orders.status, "pending"))).returning({ id: orders.id });
        if (!updated.length) throw new CustomerError("already-submitted", 409);
        await tx.delete(otpVerifications).where(eq(otpVerifications.orderPublicId, publicId));
      } else await tx.insert(orders).values({ publicId, ...values, status: "pending" });
    });
    const response = json({ orderId: publicId, totalCents: priced.totalCents, status: "pending" }, data.orderId ? 200 : 201);
    response.cookies.set(ORDER_COOKIE, raw, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 8 * 3600 });
    return response;
  } catch (error) {
    if (error instanceof CustomerError) { console.error("Request creation rejected", error.code, error.status); return json({ error: error.code }, error.status); }
    console.error("Request creation failed", error instanceof Error ? `${error.name}: ${error.message}` : error, error instanceof Error && error.cause ? `cause: ${error.cause}` : "");
    return json({ error: "request-failed" }, 400);
  }
}
