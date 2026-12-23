/** Contract start date of the online activation, shared by the form and the server.
 * A legal-address company that is already incorporated may backdate it (to match its incorporation) by up to 48 months. */
export const START_DATE_PAST_MONTHS = 48;
const AHEAD_MONTHS = 24;

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0); // 31 Jan + 1 month → end of February
  return d.toISOString().slice(0, 10);
}

const romeDay = (now: Date) => now.toLocaleDateString("en-CA", { timeZone: "Europe/Rome" });

export function startDateMin(pastAllowed: boolean, now = new Date()): string {
  return pastAllowed ? addMonths(romeDay(now), -START_DATE_PAST_MONTHS) : romeDay(now);
}

/** "" when the date is fine; "expired" when a backdated contract of that duration would already be over. */
export function startDateProblem(value: string, { pastAllowed, months, now = new Date() }: { pastAllowed: boolean; months: number; now?: Date }): "" | "invalid" | "expired" {
  const date = new Date(`${value}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "invalid";
  const today = romeDay(now);
  if (value < startDateMin(pastAllowed, now) || value > addMonths(today, AHEAD_MONTHS)) return "invalid";
  return value < today && addMonths(value, months) <= today ? "expired" : "";
}
