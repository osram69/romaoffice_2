"use client";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { staffLoginAction } from "@/lib/staff-actions";
import { BrandWords } from "@/components/BrandWords";

export default function StaffLoginPage() {
  const [state, action, pending] = useActionState(staffLoginAction, { error: false });
  const params = useSearchParams();
  const next = params.get("next") || "";
  return (
    <div className="gestione-login-page">
      <form action={action} className="gestione-login-box">
        <h1>Accesso Dashboard</h1>
        <p style={{ textAlign: "center", marginTop: -16, marginBottom: 24, fontSize: 14 }}><BrandWords /></p>
        {params.get("expired") && !state.error && <div className="gestione-login-error">Il codice è scaduto o non è più valido: accedi di nuovo.</div>}
        {state.error && <div className="gestione-login-error">{state.message ?? "Username o password errati"}</div>}
        <input type="hidden" name="next" value={next} />
        <div className="form-group">
          <label htmlFor="username">Username</label>
          <input id="username" name="username" type="text" required autoFocus autoComplete="username" />
        </div>
        <div className="form-group">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <button type="submit" disabled={pending} className="gestione-btn-primary">
          {pending ? "Verifica..." : "Login"}
        </button>
      </form>
    </div>
  );
}
