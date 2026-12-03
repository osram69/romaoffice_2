import { z } from "zod";
import type { ServiceCode } from "./pricing";
import { BASE_URL } from "./site";
// Same form as the PDF, filled in online; the mobile number is verified by SMS, which acts as the signature.
export const requestFormUrl = (service: ServiceCode, lang: "it" | "en") => `${BASE_URL}${lang === "it" ? "/richiesta-domiciliazione.html" : "/en/domiciliation-request.html"}?service=${service}`;

export const standardOfferSchema = z.object({
  requestId: z.string().uuid(), service: z.enum(["legal_unit", "postal"]), lang: z.enum(["it", "en"]),
  title: z.enum(["Mr", "Ms"]), firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254).transform(s => s.toLowerCase()), notes: z.string().trim().max(1000).optional().default(""),
  consent: z.literal(true), website: z.string().max(0).optional(),
});
export type StandardOfferInput = z.infer<typeof standardOfferSchema>;
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
