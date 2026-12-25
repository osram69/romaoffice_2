// Home address of the person buying online. Needed to invoice in their own name: asked when the company is not yet
// incorporated and for the postal service (which a private citizen can buy), not to an incorporated company.

export type ResidenceFields = { representativeResAddress?: string; representativeResCap?: string; representativeResCity?: string; representativeResProv?: string };
/** The residence as the customer typed it in the online contract (page 1 and Allegato 3). */
export type ContractResidence = {
  repResVia: string; repResCap: string; repResCitta: string; repResProv: string;
  rappresentante: { resVia: string; resCap: string; resComune: string; resProv: string };
};
type BuyerData = ResidenceFields & {
  representativeFirstName?: string; representativeLastName?: string; representativeName?: string;
  representativeTaxCode?: string; email?: string; phone?: string;
};
export type BuyerCardData = {
  firstName: string; lastName: string; fullName: string; taxCode: string;
  residence: string; residenceFromContract: boolean; email: string; phone: string;
};

export function residenceRequired(service: "legal_unit" | "postal", companyExists: boolean): boolean {
  return service === "postal" || !companyExists;
}

const clean = (value?: string) => (value ?? "").trim();
function line(via?: string, cap?: string, city?: string, prov?: string): string {
  const place = [clean(cap), clean(city), clean(prov) && `(${clean(prov).toUpperCase()})`].filter(Boolean).join(" ");
  return [clean(via), place].filter(Boolean).join(", ");
}

/** "Via Roma 1, 00185 Roma (RM)", or "" when nothing was filled in. */
export function formatResidence(d: ResidenceFields): string {
  return line(d.representativeResAddress, d.representativeResCap, d.representativeResCity, d.representativeResProv);
}

/** What the "Ordini Online" card shows about the buyer; null when the order holds no buyer data. */
export function buyerCard(data: BuyerData | null, contract?: ContractResidence): BuyerCardData | null {
  const firstName = clean(data?.representativeFirstName), lastName = clean(data?.representativeLastName);
  const fullName = clean(data?.representativeName) || [firstName, lastName].filter(Boolean).join(" ");
  if (!data || !fullName) return null;
  let residence = formatResidence(data);
  const residenceFromContract = !residence && Boolean(contract);
  if (residenceFromContract) {
    const r = contract!.rappresentante;
    residence = line(r.resVia, r.resCap, r.resComune, r.resProv) || line(contract!.repResVia, contract!.repResCap, contract!.repResCitta, contract!.repResProv);
  }
  return { firstName, lastName, fullName, taxCode: clean(data.representativeTaxCode).toUpperCase(), residence, residenceFromContract: residenceFromContract && Boolean(residence), email: clean(data.email), phone: clean(data.phone) };
}
