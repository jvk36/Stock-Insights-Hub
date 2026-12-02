import * as cheerio from "cheerio";

export interface RawHolding {
  name: string;
  cusip: string;
  marketValueThousands: number;
  shares: number;
}

export function parseInfoTable(xml: string, valueMultiplier?: number): { holdings: RawHolding[]; computedTotalThousands: number } {
  const cleanXml = xml.replace(/<(\/?)\s*\w+:/g, "<$1");
  const $ = cheerio.load(cleanXml, { xmlMode: true });
  const byName = new Map<string, RawHolding>();
  $("infoTable").each((_, el) => {
    const shPrn = $(el).find("sshPrnamtType").text().trim().toUpperCase();
    const putCall = $(el).find("putCall").text().trim();
    if (shPrn !== "SH" || putCall !== "") return;
    const issuer = $(el).find("nameOfIssuer").text().trim();
    const cusip = $(el).find("cusip").text().trim().toUpperCase();
    if (!issuer || !cusip) return;
    const title = $(el).find("titleOfClass").text().trim().toUpperCase();
    // Preserve issuer-level common-share aggregation, but never add rights
    // to common shares. The exact identifier also keeps distinct rights apart.
    const rights = /\b(RIGHTS?|RTS?)\b/.test(title);
    const name = rights ? `${issuer} (Rights:${cusip})` : issuer;
    const value = parseInt($(el).find("value").text().trim() || "0", 10) * (valueMultiplier ?? 1);
    const shares = parseInt($(el).find("sshPrnamt").text().trim() || "0", 10);
    const existing = byName.get(name);
    if (existing) {
      existing.marketValueThousands += value;
      existing.shares += shares;
    } else {
      byName.set(name, { name, cusip, marketValueThousands: value, shares });
    }
  });
  const holdings = [...byName.values()];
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
