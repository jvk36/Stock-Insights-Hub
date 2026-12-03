/** SEC security classes, not issuer names or ticker-lookup failures, determine
 * whether a position is common equity. ETFs/ADRs and ordinary shares stay visible. */
export function nonCommonClass(title: string, shareType = "SH", putCall = ""): string | null {
  if (putCall.trim()) return `Option ${putCall.trim().toUpperCase()}`;
  if (shareType.trim().toUpperCase() === "PRN") return "Debt";
  if (/\b(RIGHTS?|RTS?)\b/i.test(title)) return "Rights";
  if (/\b(WARRANTS?|WTS?|WS|WARR)\b|\bW\s+EXP\b/i.test(title)) return "Warrants";
  if (/\b(PREFERRED|PREF|PFD|PRF)\b/i.test(title)) return "Preferred";
  if (/\b(NOTES?|BONDS?|DEBENTURES?|DEBT|CV|CONV|CONVERTIBLE)\b/i.test(title)) return "Debt";
  // Common partnership/trust units are equity. "Unit" alone (or "UNIT COM")
  // is not evidence of a warrant package; explicit warrants are handled above.
  return null;
}

export function isNonCommon13f(h: { cusip: string; name: string }): boolean {
  // Exact legacy identities, plus class markers preserved by the XML parser.
  return h.cusip.trim().toUpperCase() === "812215101"
    || h.cusip.trim().toUpperCase() === "674599162"
    || /\((?:Rights|Non-common [^:()]+):[A-Z0-9]+\)$/.test(h.name);
}

export const HOLDINGS_VERSION = 1;
