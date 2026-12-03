import * as cheerio from "cheerio";
import { nonCommonClass } from "./thirteen-f-security";

export interface RawHolding {
  name: string;
  cusip: string;
  marketValueThousands: number;
  shares: number;
}

export function parseInfoTable(xml: string, valueMultiplier?: number): { holdings: RawHolding[]; computedTotalThousands: number } {
  const cleanXml = xml.replace(/<(\/?)\s*\w+:/g, "<$1");
  const $ = cheerio.load(cleanXml, { xmlMode: true });
  const bySecurity = new Map<string, RawHolding>();
  $("infoTable").each((_, el) => {
    const shPrn = $(el).find("sshPrnamtType").text().trim().toUpperCase();
    const putCall = $(el).find("putCall").text().trim();
    const issuer = $(el).find("nameOfIssuer").text().trim();
    const cusip = $(el).find("cusip").text().trim().toUpperCase();
    if (!issuer || !cusip) return;
    const title = $(el).find("titleOfClass").text().trim().toUpperCase();
    // Preserve issuer-level common-share aggregation, but never add rights
    // to common shares. The exact identifier also keeps distinct rights apart.
    const kind = nonCommonClass(title, shPrn, putCall);
    const name = kind === "Rights" ? `${issuer} (Rights:${cusip})`
      : kind ? `${issuer} (Non-common ${kind}:${cusip})` : issuer;
    const value = parseInt($(el).find("value").text().trim() || "0", 10) * (valueMultiplier ?? 1);
    const shares = parseInt($(el).find("sshPrnamt").text().trim() || "0", 10);
    // Generic trust/issuer names can cover many unrelated common securities.
    // Aggregate repeated report lines only for the same exact security/class.
    const key = `${cusip}:${kind ?? "Common"}`;
    const existing = bySecurity.get(key);
    if (existing) {
      existing.marketValueThousands += value;
      existing.shares += shares;
    } else {
      bySecurity.set(key, { name, cusip, marketValueThousands: value, shares });
    }
  });
  const holdings = [...bySecurity.values()];
  const names = new Map<string, number>();
  for (const h of holdings) names.set(h.name, (names.get(h.name) ?? 0) + 1);
  // Storage has a unique (filing, name) key. Preserve distinct CUSIPs instead of
  // merging their values under an arbitrary ticker to satisfy that constraint.
  for (const h of holdings) if ((names.get(h.name) ?? 0) > 1) h.name += ` (CUSIP:${h.cusip})`;
  if (valueMultiplier !== undefined) {
    for (const h of holdings) h.marketValueThousands = Math.round(h.marketValueThousands);
  }
  let computedTotalThousands = holdings.reduce((sum, h) => sum + h.marketValueThousands, 0);
  if (valueMultiplier === undefined && holdings.length > 0 && computedTotalThousands / holdings.length > 10_000_000) {
    for (const h of holdings) h.marketValueThousands = Math.round(h.marketValueThousands / 1000);
    computedTotalThousands = Math.round(computedTotalThousands / 1000);
  }
  return { holdings, computedTotalThousands };
}
