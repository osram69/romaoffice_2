"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { staffResendCodeAction, staffVerifyCodeAction } from "@/lib/staff-actions";
import { CodeBoxes } from "./CodeBoxes";

type FormState = { error: boolean; message?: string };

export function StaffCodeForm({ maskedEmail, resendIn }: { maskedEmail: string; resendIn: number }) {
  const form = useRef<HTMLFormElement>(null);
  // After a wrong code the boxes start again empty, with the focus on the first one (a new key remounts them).
  const [round, setRound] = useState(0);
  // Moment from which a new code can be requested; `now` ticks once a second only while waiting.
  const [until, setUntil] = useState(() => Date.now() + resendIn * 1000); const [now, setNow] = useState(() => Date.now());
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  const waiting = wait > 0;
  useEffect(() => { if (!waiting) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [waiting]);
  const [state, action, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const result = await staffVerifyCodeAction(prev, data); if (result.error) setRound(r => r + 1); return result;
  }, { error: false } as FormState);
  const [resendState, resendAction, resending] = useActionState(async (prev: FormState) => {
    const result = await staffResendCodeAction(prev); if (!result.error) { setUntil(Date.now() + 60000); setNow(Date.now()); } return result;
  }, { error: false } as FormState);
  return (
    <div className="gestione-login-page">
      <div className="gestione-login-box">
        <h1>Codice di accesso</h1>
        <p className="code-intro">Abbiamo inviato un codice di 6 cifre a <strong>{maskedEmail}</strong>. Inseriscilo qui sotto: puoi anche incollarlo.</p>
        {state.error && state.message && <div className="gestione-login-error" role="alert">{state.message}</div>}
        {resendState.message && <div className={resendState.error ? "gestione-login-error" : "gestione-login-info"} role="status">{resendState.message}</div>}
        <form ref={form} action={action}>
          <CodeBoxes key={round} autoFocus disabled={pending} onComplete={() => form.current?.requestSubmit()} />
          <button type="submit" disabled={pending} className="gestione-btn-primary">{pending ? "Verifica..." : "Conferma"}</button>
        </form>
        <form action={resendAction} className="code-resend">
          <button type="submit" disabled={resending || wait > 0} className="code-link">{wait > 0 ? `Invia di nuovo il codice (${wait}s)` : "Invia di nuovo il codice"}</button>
        </form>
        <p className="code-back"><Link href="/gestione-tariffe-x9k2m7/login">Torna al login</Link></p>
      </div>
    </div>
  );
}
