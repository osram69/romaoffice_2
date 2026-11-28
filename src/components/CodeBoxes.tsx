"use client";
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";

/** Digits only, one per box. Pasting (or an autofilled SMS/email code) fills all the boxes at once. */
export function digitsOnly(value: string, max: number) { return value.replace(/\D/g, "").slice(0, max); }

export function CodeBoxes({ name = "code", length = 6, disabled, autoFocus, onComplete, label = "Codice di accesso" }: { name?: string; length?: number; disabled?: boolean; autoFocus?: boolean; onComplete?: (code: string) => void; label?: string }) {
  const [digits, setDigits] = useState<string[]>(() => Array(length).fill(""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // Runs after the render, so the hidden field already holds the full code when the form is submitted.
  const code = digits.join(""); const announced = useRef("");
  useEffect(() => { if (code.length === length && digits.every(Boolean) && announced.current !== code) { announced.current = code; onComplete?.(code); } else if (code.length !== length || !digits.every(Boolean)) announced.current = ""; });
  const focusBox = (index: number) => { const el = refs.current[Math.min(Math.max(index, 0), length - 1)]; el?.focus(); el?.select(); };

  /** Writes `value` starting at box `from`; whatever does not fit is dropped. */
  function fill(from: number, value: string) {
    const typed = digitsOnly(value, length - from); if (!typed) return;
    const next = [...digits]; [...typed].forEach((d, i) => { next[from + i] = d; });
    setDigits(next); focusBox(from + typed.length);
  }
  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const pasted = digitsOnly(event.clipboardData.getData("text"), length); if (!pasted) return;
    // A paste always replaces the whole code, whichever box has the focus.
    const next = Array(length).fill("") as string[]; [...pasted].forEach((d, i) => { next[i] = d; });
    setDigits(next); focusBox(pasted.length >= length ? length - 1 : pasted.length);
  }
  function onKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault(); const next = [...digits];
      if (next[index]) next[index] = ""; else if (index > 0) { next[index - 1] = ""; focusBox(index - 1); }
      setDigits(next);
    } else if (event.key === "ArrowLeft") { event.preventDefault(); focusBox(index - 1); }
    else if (event.key === "ArrowRight") { event.preventDefault(); focusBox(index + 1); }
  }
  return (
    <div className="code-boxes" role="group" aria-label={label}>
      <input type="hidden" name={name} value={digits.join("")} />
      {digits.map((digit, index) => (
        <input
          key={index} ref={el => { refs.current[index] = el; }} className="code-box" value={digit} disabled={disabled}
          inputMode="numeric" pattern="[0-9]*" autoComplete={index === 0 ? "one-time-code" : "off"} autoFocus={autoFocus && index === 0}
          aria-label={`Cifra ${index + 1} di ${length}`}
          onChange={event => fill(index, event.target.value)} onKeyDown={event => onKeyDown(index, event)} onPaste={onPaste} onFocus={event => event.target.select()}
        />
      ))}
    </div>
  );
}
