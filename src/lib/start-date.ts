/** Contract start date of the online activation, shared by the form and the server.
 * Legal address only: it may be backdated to match the incorporation, up to 48 months for an incorporated company, or
 * 1 month for one without a VAT number yet (deed of incorporation signed a few days ago). */
const AHEAD_MONTHS = 24;

export const startDatePastMonths = (service: string, companyExists: boolean): number => service === "postal" ? 0 : companyExists ? 48 : 1;

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0); // 31 Jan + 1 month → end of February
  return d.toISOString().slice(0, 10);
}

const romeDay = (now: Date) => now.toLocaleDateString("en-CA", { timeZone: "Europe/Rome" });

export function startDateMin(pastMonths: number, now = new Date()): string {
  return addMonths(romeDay(now), -pastMonths);
}

/** "" when the date is fine; "expired" when a backdated contract of that duration would already be over. */
export function startDateProblem(value: string, { pastMonths, months, now = new Date() }: { pastMonths: number; months: number; now?: Date }): "" | "invalid" | "expired" {
  const date = new Date(`${value}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "invalid";
  const today = romeDay(now);
  if (value < startDateMin(pastMonths, now) || value > addMonths(today, AHEAD_MONTHS)) return "invalid";
  return value < today && addMonths(value, months) <= today ? "expired" : "";
}
