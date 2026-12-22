import * as cheerio from "cheerio";
import { parseInfoTable } from "./thirteen-f-parser";

type Entry = { issuer: string; title: string; cusip: string; value: string; shares: string; rest: string };
const number = /^\$?\s*([\d,]+(?:\.\d+)?|-)\s*$/;
// Match standard 9-char CUSIPs (including space-split 6-2-1 CUSIPs), Excel-stripped
// 7–8 digit numeric CUSIPs (padded to 9 digits), and (when positioned in the CUSIP
// column) 7-char alphanumeric SEDOLs. Also allow a 9-char CUSIP starting with a
// digit to touch a preceding lowercase letter (e.g. Stock00808N202).
const cusipPattern = /(?:(?:\b([A-Z0-9*@#]{6} ?[A-Z0-9*@#]{2} ?[A-Z0-9*@#])\b)|(?<=[a-z])([0-9][A-Z0-9*@#]{8})\b|\b(\d{7,8})\b)(?=\s+\$?\s*(?:[\d,]+(?:\.\d+)?|-)\s+[\d,]+(?:\.\d+)?)/gi;
const sedolInColumnPattern = /^\s*([A-Z0-9]{7})\b(?=\s+\$?\s*(?:[\d,]+(?:\.\d+)?|-)\s+[\d,]+(?:\.\d+)?)/i;
const hasEnoughCusipDigits = (raw: string) => (raw.match(/\d/g)?.length ?? 0) >= 3;
const trailingClassPattern = /^(.+?)\s+(COMMON(?:\s+STOCK)?|COM(?:\s+(?:NEW|CL\s+[A-Z]|SHS|PAR\s+\S+))?|CL\s+[A-Z]|CLASS\s+[A-Z]|SHS(?:\s+(?:NEW|CL\s+[A-Z]))?|SPONSORED\s+ADR|ADR|ADS|ORD|PREFERRED(?:\s+STOCK)?|PFD|NOTE\b.*|UNIT|UNITS|WTS?|RIGHTS|ETF|MUTUAL\s+FUND)$/i;
const normalizeCusip = (raw: string) => {
  const clean = raw.replace(/\s/g, "").toUpperCase();
  return /^\d{6,8}$/.test(clean) ? clean.padStart(9, "0") : clean;
};
const numeric = (s: string) => {
  const m = number.exec(s.trim())?.[1];
  if (!m) return undefined;
  return m === "-" ? "0" : m.replaceAll(",", "");
};
const escapeXml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Legacy 13F reports use $000 unless the table omits thousands headers and values are raw dollars. */
export function parseLegacy13f(raw: string) {
  const documents = [...raw.matchAll(/<DOCUMENT>([\s\S]*?)<\/DOCUMENT>/gi)];
  const contents = documents.length
    ? documents.filter(d => /<TYPE>\s*(?:13F-HR(?:\/A)?|INFORMATION TABLE)\s*(?:\r?\n|<)/i.test(d[1]))
      .map(d => /<TEXT>([\s\S]*?)<\/TEXT>/i.exec(d[1])?.[1] ?? "").join("\n")
    : raw;
  const $ = cheerio.load(contents);
  const entries: Entry[] = [];
  let candidates = 0;
  let hasTableHeader = false;
  let skippedDataLines = 0;
  // True HTML tables have explicit cells; SGML <S>/<C> tables need their
  // original whitespace and must not be flattened by an HTML parser.
  $("tr").each((_, row) => {
    const cells = $(row).children("td,th").map((__, c) => $(c).text().replace(/\s+/g, " ").trim()).get()
      .filter(c => c !== "" && c !== "$");
    if (cells.some(c => /NAME OF ISSUER|SECURITY/i.test(c)) && cells.some(c => /CUSIP/i.test(c))) {
      hasTableHeader = true;
    }
    const ci = cells.findIndex((c, i) => {
      if (i < 2) return false;
      const clean = c.replace(/\s/g, "");
      return /^[A-Z0-9*@#]{9}$/i.test(clean) || /^\d{7,8}$/.test(clean)
        || (/^[A-Z0-9]{7}$/i.test(clean) && /[A-Z]/i.test(clean) && /\d/.test(clean));
    });
    if (ci < 2) return;
    const value = numeric(cells[ci + 1] ?? "");
    const amount = /^\s*([\d,]+(?:\.\d+)?)(.*)$/.exec(cells[ci + 2] ?? "");
    if (!value || !amount) return;
    candidates++;
    entries.push({
      issuer: cells.slice(0, ci - 1).join(" "), title: cells[ci - 1],
      cusip: normalizeCusip(cells[ci]), value,
      shares: amount[1].replaceAll(",", ""), rest: [amount[2], ...cells.slice(ci + 3)].join(" "),
    });
  });
  if (!entries.length) {
    // Text/SGML tables: column markers or dashed/header separators define
    // issuer/class boundaries, and some filers omit repeated issuer/CUSIP on
    // allocation continuation rows.
    let previous: Entry | null = null;
    let issuerParts: string[] = [], titleParts: string[] = [];
    let classStart = -1, cusipStart = -1;
    let headerClassStart = -1;
    for (const original of contents.replace(/\r/g, "").split("\n")) {
      if (/<\/?TABLE|<PAGE>/i.test(original)) {
        previous = null; issuerParts = []; titleParts = []; classStart = -1; cusipStart = -1;
      }
      const markers = [...original.matchAll(/<[SC]>/gi)];
      const tableMarkers = /<TABLE>/i.test(original) && markers.length >= 3;
      if (tableMarkers || (markers.length >= 4 && /^<S>/i.test(original.trim()))) {
        classStart = markers[tableMarkers ? 0 : 1].index!;
        cusipStart = markers[tableMarkers ? 1 : 2].index!;
        issuerParts = []; titleParts = [];
        continue;
      }
      const line = original.replace(/<[^>]*>/g, "").replaceAll("&amp;", "&");
      if (!line.trim()) continue;
      if (/^\s*(?:-\s+)?[-_=]{3,}(?:\s+[-_=]{2,}){3,}\s*$/.test(line)) {
        if (classStart < 0) {
          const runs = [...line.matchAll(/[-_=]{2,}/g)];
          if (runs.length >= 4) {
            classStart = runs[1].index!;
            cusipStart = runs[2].index!;
          }
        }
        issuerParts = []; titleParts = [];
        continue;
      }
      if (/CUSIP|Name of Issuer|Column \d|Thousands|Voting Authority/i.test(line)) {
        if (/(?:NAME OF ISSUER|SECURITY)/i.test(line) && /CUSIP/i.test(line)) {
          hasTableHeader = true;
          const clsMatch = /-?TITLE OF CLASS-?|\bCLASS\b/i.exec(line);
          if (clsMatch) headerClassStart = clsMatch.index;
        }
        continue;
      }
      const searchOffset = cusipStart >= 0 ? Math.max(0, cusipStart - 3) : 0;
      const slice = searchOffset > 0 ? line.slice(searchOffset) : line;
      let matchIndex = -1;
      let matchLength = 0;
      let matchedCusip = "";
      for (const m of slice.matchAll(cusipPattern)) {
        const candidate = m[1] ?? m[2] ?? m[3] ?? "";
        if (hasEnoughCusipDigits(candidate)) {
          matchIndex = searchOffset + m.index!;
          matchLength = m[0].length;
          matchedCusip = candidate;
          break;
        }
      }
      if (matchIndex < 0 && cusipStart >= 0) {
        const sedol = sedolInColumnPattern.exec(slice);
        if (sedol && /[A-Z]/i.test(sedol[1]) && /\d/.test(sedol[1])) {
          const tokenOffset = sedol[0].indexOf(sedol[1]);
          matchIndex = searchOffset + sedol.index + tokenOffset;
          matchLength = sedol[1].length;
          matchedCusip = sedol[1];
        }
      }
      if (matchIndex >= 0 && matchedCusip) {
        const tail = line.slice(matchIndex + matchLength);
        const amounts = /^\s+\$?\s*([\d,]+(?:\.\d+)?|-)\s+([\d,]+(?:\.\d+)?)(.*)$/.exec(tail);
        if (!amounts) continue;
        candidates++;
        const prefix = line.slice(0, matchIndex).trimEnd();
        let issuer = "", title = "";
        if (classStart >= 0 && cusipStart >= 0) {
          issuer = [...issuerParts, line.slice(0, classStart).trim()].filter(Boolean).join(" ");
          title = [...titleParts, line.slice(classStart, matchIndex).trim()].filter(Boolean).join(" ");
          if (!issuer && prefix.trim()) {
            const parts = prefix.trim().split(/\s{2,}|\t+/);
            if (parts.length >= 2) {
              title = parts.pop()!;
              issuer = [...issuerParts, parts.join(" ")].join(" ").trim();
            } else {
              issuer = prefix.trim();
            }
          }
        } else {
          const parts = prefix.trim().split(/\s{2,}|\t+/);
          if (parts.length >= 2) {
            title = parts.pop()!;
            issuer = [...issuerParts, parts.join(" ")].join(" ").trim();
          } else {
            const trailing = trailingClassPattern.exec(prefix.trim());
            if (trailing) {
              issuer = [...issuerParts, trailing[1].trim()].filter(Boolean).join(" ");
              title = trailing[2].trim();
            } else if (headerClassStart > 0 && headerClassStart < prefix.length) {
              const splitIdx = prefix.lastIndexOf(" ", headerClassStart + 2);
              if (splitIdx > 0) {
                issuer = [...issuerParts, prefix.slice(0, splitIdx).trim()].filter(Boolean).join(" ");
                title = prefix.slice(splitIdx).trim();
              }
            }
          }
          if (!issuer && !title) throw new Error("Legacy 13F issuer/class columns could not be identified");
        }
        if (!issuer || (!title && (classStart < 0 || cusipStart < 0))) {
          throw new Error("Legacy 13F security identity is incomplete");
        }
        previous = {
          issuer, title, cusip: normalizeCusip(matchedCusip),
          value: amounts[1] === "-" ? "0" : amounts[1].replaceAll(",", ""),
          shares: amounts[2].replaceAll(",", ""), rest: amounts[3],
        };
        entries.push(previous);
        issuerParts = []; titleParts = [];
      } else if (classStart >= 0) {
        const issuer = line.slice(0, classStart).trim();
        const title = line.slice(classStart, cusipStart).trim();
        const continuation = /^\s+\$?\s*([\d,]+(?:\.\d+)?|-)\s+([\d,]+(?:\.\d+)?)(.*)$/.exec(line);
        if (previous && !issuer && !title && continuation) {
          candidates++;
          entries.push({
            ...previous,
            value: continuation[1] === "-" ? "0" : continuation[1].replaceAll(",", ""),
            shares: continuation[2].replaceAll(",", ""),
            rest: continuation[3],
          });
        } else if (issuer && !/\d/.test(issuer) && !/^[-_=]+$/.test(issuer)) {
          issuerParts.push(issuer);
          if (title) titleParts.push(title);
        } else if (/\b(?:SH|PRN)\b\s+(?:PUT|CALL\s+)?(?:SOLE|DEFINED|SHARED|OTHER)\b/i.test(line) && /\d{2,}/.test(line)) {
          skippedDataLines++;
        }
      } else if (/^\s*[A-Z][A-Z &.,'-]*\s*$/i.test(line) && line.trim().length < 45) {
        issuerParts.push(line.trim());
      } else if (/\b(?:SH|PRN)\b\s+(?:PUT|CALL\s+)?(?:SOLE|DEFINED|SHARED|OTHER)\b/i.test(line) && /\d{2,}/.test(line)) {
        skippedDataLines++;
      }
    }
  }
  if (!entries.length) throw new Error("No supported legacy 13F holdings table found");
  // Strip EDGAR fixed-record "D " detail-row prefix when used consistently across the table.
  if (entries.length >= 3 && entries.filter(e => /^D\s+/.test(e.issuer)).length / entries.length >= 0.8) {
    for (const e of entries) e.issuer = e.issuer.replace(/^D\s+/, "");
  }
  const xml = `<informationTable>${entries.map(e => {
    const putCall = /\b(PUT|CALL)\b/i.exec(`${e.title} ${e.rest}`)?.[1]?.toUpperCase() ?? "";
    const shareType = /\bPRN\b/i.test(e.rest) ? "PRN" : "SH";
    return `<infoTable><nameOfIssuer>${escapeXml(e.issuer)}</nameOfIssuer><titleOfClass>${escapeXml(e.title)}</titleOfClass><cusip>${e.cusip}</cusip><value>${e.value}</value><sshPrnamt>${e.shares}</sshPrnamt><sshPrnamtType>${shareType}</sshPrnamtType><putCall>${putCall}</putCall></infoTable>`;
  }).join("")}</informationTable>`;
  const plain = $.root().text().replace(/\s+/g, " ");
  // Detect rare pre-XML tables that report raw dollars without any thousands header.
  const hasThousandsHint = /x\s*\$?\s*1,?000|\(\s*\$?\s*000\s*\)|thousands/i.test(plain);
  let valueMultiplier = 1;
  if (!hasThousandsHint) {
    const ratios = entries
      .filter(e => !/\b(PUT|CALL|PRN)\b/i.test(`${e.title} ${e.rest}`))
      .map(e => ({ v: Number(e.value), s: Number(e.shares) }))
      .filter(x => x.v > 0 && x.s > 0)
      .map(x => x.v / x.s)
      .sort((a, b) => a - b);
    if (ratios.length >= 5 && ratios[Math.floor(ratios.length / 2)] > 5) {
      valueMultiplier = 0.001;
    }
  }
  const result = parseInfoTable(xml, valueMultiplier);
  const count = /(?:Form 13F )?Information Table Entry Total\s*:\s*([\d,]+)/i.exec(plain);
  const total = /(?:Form 13F )?Information Table Value Total\s*:\s*\$?\s*([\d,]+(?:\s\d{3})*(?:\.\d+)?)(?:\s*(billion|million|thousand))?/i.exec(plain);
  if (count && Number(count[1].replaceAll(",", "")) !== candidates) {
    throw new Error(`Incomplete legacy 13F: parsed ${candidates} of ${count[1]} reported entries`);
  }
  if (!count && !total) {
    const hasBlankSummary = /(?:Form 13F )?Information Table (?:Entry|Value) Total\s*:/i.test(plain);
    if (!hasBlankSummary && !hasTableHeader) {
      throw new Error("Legacy 13F has no summary count or value to verify parsing completeness");
    }
    if (skippedDataLines > 0) {
      throw new Error(`Incomplete legacy 13F: skipped ${skippedDataLines} unparsed holdings rows`);
    }
  }
  if (total) {
    const rawTotalStr = total[1].replace(/[\s,]/g, "");
    const rawTotal = Number(rawTotalStr);
    const unit = total[2]?.toLowerCase();
    const decimals = rawTotalStr.includes(".") ? rawTotalStr.split(".")[1].length : 0;
    let reported = rawTotal;
    let tolerance = Math.max(1, candidates / 2);
    if (unit === "billion") {
      reported = rawTotal * 1_000_000;
      tolerance = Math.max(tolerance, 10 ** (-decimals) * 1_000_000 * 0.55);
    } else if (unit === "million") {
      reported = rawTotal * 1_000;
      tolerance = Math.max(tolerance, 10 ** (-decimals) * 1_000 * 0.55);
    }
    // Some legacy covers (e.g. Fisher 2012) report dollars despite table
    // values explicitly being x$1000. Only reconcile an exact 1000x cover
    // discrepancy; never rescale the individual table values heuristically.
    if (Math.abs(reported - result.computedTotalThousands) > tolerance
      && (unit || Math.abs(reported / 1000 - result.computedTotalThousands) > tolerance)) {
      throw new Error("Legacy 13F holdings do not reconcile to the reported total");
    }
  }
  return result;
}
