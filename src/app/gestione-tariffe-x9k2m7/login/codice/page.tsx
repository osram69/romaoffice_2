import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { StaffCodeForm } from "@/components/StaffCodeForm";
import { getChallengeInfo, STAFF_CHALLENGE_COOKIE } from "@/lib/staff-2fa";

export const dynamic = "force-dynamic";

/** Second login step: without a valid pending code request (cookie set after the password) this page is never shown. */
export default async function StaffCodePage() {
  const info = await getChallengeInfo((await cookies()).get(STAFF_CHALLENGE_COOKIE)?.value);
  if (!info) redirect("/gestione-tariffe-x9k2m7/login?expired=1");
  return <StaffCodeForm maskedEmail={info.maskedEmail} resendIn={info.resendIn} />;
}
