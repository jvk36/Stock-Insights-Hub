import * as cheerio from "cheerio";
import { parseInfoTable } from "./thirteen-f-parser";

type Entry = { issuer: string; title: string; cusip: string; value: string; shares: string; rest: string };
const number = /^\$?\s*([\d,]+(?:\.\d+)?)\s*$/;
// Some old filings use manager-assigned nine-character identifiers ending in
// a letter. Preserve them verbatim; never invent a valid CUSIP/ticker for them.
const cusipPattern = /\b([A-Z0-9*@#]{6}\s?[A-Z0-9*@#]{2}\s?[A-Z0-9*@#])\b(?=\s+\$?\s*[\d,]+(?:\.\d+)?\s+[\d,]+(?:\.\d+)?)/i;
const numeric = (s: string) => number.exec(s.trim())?.[1]?.replaceAll(",", "");
const escapeXml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Legacy 13F reports use $000. Never apply the post-2023 XML dollar conversion. */
export function parseLegacy13f(raw: string) {
  const documents = [...raw.matchAll(/<DOCUMENT>([\s\S]*?)<\/DOCUMENT>/gi)];
  const contents = documents.length
    ? documents.filter(d => /<TYPE>\s*(?:13F-HR(?:\/A)?|INFORMATION TABLE)\s*(?:\r?\n|<)/i.test(d[1]))
      .map(d => /<TEXT>([\s\S]*?)<\/TEXT>/i.exec(d[1])?.[1] ?? "").join("\n")
    : raw;
  const $ = cheerio.load(contents);
  const entries: Entry[] = [];
  let candidates = 0;
  // True HTML tables have explicit cells; SGML <S>/<C> tables need their
  // original whitespace and must not be flattened by an HTML parser.
  $("tr").each((_, row) => {
    const cells = $(row).children("td,th").map((__, c) => $(c).text().replace(/\s+/g, " ").trim()).get()
      .filter(c => c !== "" && c !== "$");
    const ci = cells.findIndex((c, i) => i >= 2 && /^[A-Z0-9*@#]{9}$/i.test(c.replace(/\s/g, "")));
    if (ci < 2) return;
    const value = numeric(cells[ci + 1] ?? "");
    const amount = /^\s*([\d,]+(?:\.\d+)?)(.*)$/.exec(cells[ci + 2] ?? "");
    if (!value || !amount) return;
    candidates++;
    entries.push({
      issuer: cells.slice(0, ci - 1).join(" "), title: cells[ci - 1],
      cusip: cells[ci].replace(/\s/g, "").toUpperCase(), value,
      shares: amount[1].replaceAll(",", ""), rest: [amount[2], ...cells.slice(ci + 3)].join(" "),
    });
  });
  if (!entries.length) {
    // Text/SGML tables: column markers define issuer/class boundaries, and
    // some filers omit repeated issuer/CUSIP on allocation continuation rows.
    let previous: Entry | null = null;
    let issuerParts: string[] = [], titleParts: string[] = [];
    let classStart = -1, cusipStart = -1;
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
      if (!line.trim() || /CUSIP|Name of Issuer|Column \d|Thousands|Voting Authority/i.test(line)) continue;
      const match = cusipPattern.exec(line);
      if (match) {
        const tail = line.slice(match.index + match[0].length);
        const amounts = /^\s+\$?\s*([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)(.*)$/.exec(tail);
        if (!amounts) continue;
        candidates++;
        const prefix = line.slice(0, match.index).trimEnd();
        let issuer: string, title: string;
        if (classStart >= 0 && cusipStart >= 0) {
          issuer = [...issuerParts, line.slice(0, classStart).trim()].filter(Boolean).join(" ");
          title = [...titleParts, line.slice(classStart, match.index).trim()].filter(Boolean).join(" ");
        } else {
          const parts = prefix.trim().split(/\s{2,}|\t+/);
          if (parts.length < 2) throw new Error("Legacy 13F issuer/class columns could not be identified");
          title = parts.pop()!;
          issuer = [...issuerParts, parts.join(" ")].join(" ").trim();
        }
        if (!issuer || !title) throw new Error("Legacy 13F security identity is incomplete");
        previous = {
          issuer, title, cusip: match[1].replace(/\s/g, "").toUpperCase(),
          value: amounts[1].replaceAll(",", ""), shares: amounts[2].replaceAll(",", ""), rest: amounts[3],
        };
        entries.push(previous);
        issuerParts = []; titleParts = [];
      } else if (classStart >= 0) {
        const issuer = line.slice(0, classStart).trim();
        const title = line.slice(classStart, cusipStart).trim();
        const continuation = /^\s+\$?\s*([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)(.*)$/.exec(line);
        if (previous && !issuer && !title && continuation) {
          candidates++;
          entries.push({ ...previous, value: continuation[1].replaceAll(",", ""), shares: continuation[2].replaceAll(",", ""), rest: continuation[3] });
        } else if (issuer && !/\d/.test(issuer) && !/^[-_=]+$/.test(issuer)) {
          issuerParts.push(issuer);
          if (title) titleParts.push(title);
        }
      } else if (/^\s*[A-Z][A-Z &.,'-]*\s*$/i.test(line) && line.trim().length < 45) {
        issuerParts.push(line.trim());
      }
    }
  }
  if (!entries.length) throw new Error("No supported legacy 13F holdings table found");
  const xml = `<informationTable>${entries.map(e => {
    const putCall = /\b(PUT|CALL)\b/i.exec(`${e.title} ${e.rest}`)?.[1]?.toUpperCase() ?? "";
    const shareType = /\bPRN\b/i.test(e.rest) ? "PRN" : "SH";
    return `<infoTable><nameOfIssuer>${escapeXml(e.issuer)}</nameOfIssuer><titleOfClass>${escapeXml(e.title)}</titleOfClass><cusip>${e.cusip}</cusip><value>${e.value}</value><sshPrnamt>${e.shares}</sshPrnamt><sshPrnamtType>${shareType}</sshPrnamtType><putCall>${putCall}</putCall></infoTable>`;
  }).join("")}</informationTable>`;
  const result = parseInfoTable(xml, 1);
  const plain = $.root().text().replace(/\s+/g, " ");
  const count = /(?:Form 13F )?Information Table Entry Total\s*:\s*([\d,]+)/i.exec(plain);
  const total = /(?:Form 13F )?Information Table Value Total\s*:\s*\$?\s*([\d,]+(?:\.\d+)?)/i.exec(plain);
  if (count && Number(count[1].replaceAll(",", "")) !== candidates) {
    throw new Error(`Incomplete legacy 13F: parsed ${candidates} of ${count[1]} reported entries`);
  }
  if (!count && !total) throw new Error("Legacy 13F has no summary count or value to verify parsing completeness");
  if (total) {
    const reported = Number(total[1].replaceAll(",", ""));
    const tolerance = Math.max(1, candidates / 2);
    // Some legacy covers (e.g. Fisher 2012) report dollars despite table
    // values explicitly being x$1000. Only reconcile an exact 1000x cover
    // discrepancy; never rescale the individual table values heuristically.
    if (Math.abs(reported - result.computedTotalThousands) > tolerance
      && Math.abs(reported / 1000 - result.computedTotalThousands) > tolerance) {
      throw new Error("Legacy 13F holdings do not reconcile to the reported total");
    }
  }
  return result;
}
