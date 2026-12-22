/** The company buying in an online order, as shown in the back-office list. `toBeIncorporated` only when the customer
 * said the company does not exist yet (orders saved before that question was asked are left unmarked). */
export function orderCompany(data: { companyName?: string; companyExists?: boolean } | null): { name: string; toBeIncorporated: boolean } {
  const name = data?.companyName?.trim() ?? "";
  return { name, toBeIncorporated: Boolean(name) && data?.companyExists === false };
}
