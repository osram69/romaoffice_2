import { RECAPTCHA_TIMEOUT_MS, runRecaptcha } from "./recaptcha-client";

declare global { interface Window { grecaptcha?: { ready: (cb: () => void) => void; execute: (siteKey: string, opts: { action: string }) => Promise<string> } } }
const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
let recaptchaScriptPromise: Promise<void> | null = null;

// reCAPTCHA v3 is invisible and only needed where a form has no other verification (this one has
// no SMS/email confirmation loop) — skipped entirely when the site key isn't configured, so local
// dev without the key still works exactly as before.
//
// It never hangs: a rejected site key, a blocked script or a silent Google all end with no token
// after RECAPTCHA_TIMEOUT_MS, so the form can show "send failed" instead of spinning forever.
export async function getRecaptchaToken(action: string): Promise<string | undefined> {
  if (!RECAPTCHA_SITE_KEY) return undefined;
  try {
    if (!window.grecaptcha) {
      recaptchaScriptPromise ??= new Promise<void>(resolve => {
        const script = document.createElement("script");
        script.src = `https://www.google.com/recaptcha/api.js?render=${RECAPTCHA_SITE_KEY}`;
        script.onload = () => resolve(); script.onerror = () => resolve();
        document.head.appendChild(script);
        setTimeout(resolve, RECAPTCHA_TIMEOUT_MS);
      });
      await recaptchaScriptPromise;
    }
    if (!window.grecaptcha) return undefined;
    return await runRecaptcha(window.grecaptcha, RECAPTCHA_SITE_KEY, action);
  } catch {
    return undefined;
  }
}
