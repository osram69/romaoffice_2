import type { Lang } from "./pricing";

// What the customer wants the address for. Same service, same price list; only the office hours (local unit) and the
// notices change. Pure module (no server-only imports): used by prices, terms, schemas, emails, PDF, forms and the chat.
export const ADDRESS_TYPES = ["registered_office", "local_unit", "secondary_office"] as const;
export type AddressType = (typeof ADDRESS_TYPES)[number];
export const DEFAULT_ADDRESS_TYPE: AddressType = "registered_office";
/** Hours of temporary office rental added to a local unit, to justify the use of the address. */
export const LOCAL_UNIT_HOURS = 5;
/** Catalogue item (service_addons.code) that prices those hours. */
export const OFFICE_HOURS_ADDON = "legal_office_hours";

export function isAddressType(value: unknown): value is AddressType {
  return typeof value === "string" && (ADDRESS_TYPES as readonly string[]).includes(value);
}

/** Orders saved before address types existed have no value: they are registered offices. */
export function normalizeAddressType(value: unknown): AddressType {
  return isAddressType(value) ? value : DEFAULT_ADDRESS_TYPE;
}

const LABELS: Record<AddressType, [string, string]> = {
  registered_office: ["Sede legale", "Registered office"],
  local_unit: ["Unità locale", "Local unit"],
  secondary_office: ["Sede secondaria", "Secondary office"],
};
export function addressTypeLabel(type: AddressType | undefined, lang: Lang): string {
  return LABELS[normalizeAddressType(type)][lang === "it" ? 0 : 1];
}

const INPS = {
  it: "Attenzione: la nostra sede non può essere indicata all’INPS come luogo di lavoro stabile di dipendenti o collaboratori.",
  en: "Warning: our address cannot be given to INPS (the Italian social security institute) as the stable workplace of employees or collaborators.",
};

/** Notices shown under the type menu and written into the terms the customer accepts. `hourPrice` is the formatted
 * catalogue price of one office hour (empty when the catalogue has none: the sentence then carries no figure). */
export function addressTypeNotices(type: AddressType, lang: Lang, hourPrice: string): string[] {
  const it = lang === "it";
  if (type === "local_unit") {
    const price = hourPrice ? ` (${hourPrice} ${it ? "+ IVA/ora" : "+ VAT/hour"})` : "";
    return it ? [
      `Per l’unità locale si aggiungono automaticamente al totale ${LOCAL_UNIT_HOURS} ore di utilizzo ufficio${price}, a giustificazione dell’uso dell’indirizzo.`,
      "Il centro uffici non è responsabile dell’eventuale indisponibilità delle sale da affittare; l’importo delle ore non è rimborsabile a fine contratto se non si è usufruito delle ore previste.",
      INPS.it,
    ] : [
      `For a local unit, ${LOCAL_UNIT_HOURS} hours of office use${price} are automatically added to the total, to justify the use of the address.`,
      "The office centre is not responsible for any unavailability of the rooms for hire; the amount for the hours is not refundable at the end of the agreement if the hours included were not used.",
      INPS.en,
    ];
  }
  if (type === "secondary_office") {
    return it ? [
      "La sede secondaria richiede un rappresentante stabile e l’iscrizione al Registro delle imprese, a cura e a carico del cliente.",
      INPS.it,
    ] : [
      "A secondary office requires a stable representative and registration in the Business Register, to be handled and paid for by the customer.",
      INPS.en,
    ];
  }
  return [];
}
