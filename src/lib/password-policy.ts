export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_REQUIREMENTS: { key: string; label: { it: string; en: string }; test: (password: string) => boolean }[] = [
  { key: "length", label: { it: `Almeno ${PASSWORD_MIN_LENGTH} caratteri`, en: `At least ${PASSWORD_MIN_LENGTH} characters` }, test: pw => pw.length >= PASSWORD_MIN_LENGTH },
  { key: "upper", label: { it: "Una lettera maiuscola", en: "One uppercase letter" }, test: pw => /[A-Z]/.test(pw) },
  { key: "lower", label: { it: "Una lettera minuscola", en: "One lowercase letter" }, test: pw => /[a-z]/.test(pw) },
  { key: "digit", label: { it: "Un numero", en: "One digit" }, test: pw => /[0-9]/.test(pw) },
  { key: "special", label: { it: "Un carattere speciale", en: "One special character" }, test: pw => /[^A-Za-z0-9]/.test(pw) },
];

export function passwordMeetsPolicy(password: string) {
  return password.length <= PASSWORD_MAX_LENGTH && PASSWORD_REQUIREMENTS.every(r => r.test(password));
}

const GROUPS = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!#$%&*+-=?@"];
/** Uniform random integer below `max` from the Web Crypto generator (rejection sampling, no modulo bias). Browser or Node. */
function randomBelow(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % max;
}
/** A 14-character password that always satisfies the policy; look-alike characters (0/O, 1/l/I) are left out so it can be read out or retyped. */
export function generateReadablePassword(): string {
  const all = GROUPS.join("");
  const chars = GROUPS.map(g => g[randomBelow(g.length)]);
  while (chars.length < 14) chars.push(all[randomBelow(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) { const j = randomBelow(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}
