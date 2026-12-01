import { createHmac } from "node:crypto";
import { constantEqual, secret } from "./customer-auth";

// A customer whose email and password match more than one company must say which one to enter. Nothing is stored for
// that short step: the companies the password matched travel in a signed, short-lived cookie, which the "choose" action
// checks. The cookie only lets the holder pick among those companies; the SMS code is still required afterwards.
export const PICK_COOKIE = "ros_customer_pick";
export const PICK_SECONDS = 5 * 60;

const sign = (expires: number, ids: string) => createHmac("sha256", secret()).update(`customer-pick:${expires}:${ids}`).digest("hex");

export function signPick(ids: number[], now = Date.now()): string {
  const expires = Math.floor(now / 1000) + PICK_SECONDS;
  const list = ids.join("-");
  return `${expires}.${list}.${sign(expires, list)}`;
}

/** The company ids in a valid, unexpired cookie; null for anything else (missing, forged, expired). */
export function readPick(value: string | undefined, now = Date.now()): number[] | null {
  const match = /^(\d{1,12})\.(\d{1,10}(?:-\d{1,10}){0,49})\.([a-f0-9]{64})$/.exec(value ?? "");
  if (!match) return null;
  const expires = Number(match[1]);
  if (expires < Math.floor(now / 1000)) return null;
  if (!constantEqual(match[3], sign(expires, match[2]))) return null;
  return match[2].split("-").map(Number);
}
