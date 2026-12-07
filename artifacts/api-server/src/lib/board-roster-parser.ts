import * as cheerio from "cheerio";
import type { BoardLeadershipData } from "./board-leadership";

type Member = BoardLeadershipData["boardMembers"][number];
const text = (s: string) => s.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim();

function personName(raw: string): string | null {
  const name = text(raw).replace(/\(\d+(?:,\s*\d+)*\)|[†*]/g, "")
    .replace(/\.{2,}/g, "").replace(/\s+\d+$/, "").trim();
  if (name.length > 85 || !/^[\p{Lu}][\p{L}.'’() -]+$/u.test(name)) return null;
  const words = name.split(/\s+/);
  if (words.length < 2 || words.length > 7) return null;
  if (/\b(board|directors?|committee|officers?|executive|learn|more|bio|trustees?|company|governance|name|position|president)\b/i.test(name)) return null;
  return name;
}

function member(name: string, role: string | null, age: number | null = null): Member {
  return {
    name, role, occupation: null, age, directorSince: null, tenureYears: null,
    isIndependent: null, isFounder: /\b(?:co-?)?founder\b/i.test(role ?? ""),
    sharesOwned: null,
    // A roster is not an annual-meeting election slate.
    upForElection: false, electionYear: null, electionTerm: null,
  };
}

/** Explicit director rows only: do not turn every executive into a director. */
export function parseFilingBoardRoster(html: string): Member[] {
  const $ = cheerio.load(html);
  const result: Member[] = [];
  $("table").each((_, table) => {
    const rows = $(table).find("tr").toArray();
    let nameIndex = -1, ageIndex = -1, roleIndex = -1, sinceIndex = -1;
    for (const row of rows) {
      const cells = $(row).children("td,th").toArray().map(c => text($(c).text()));
      const ni = cells.findIndex(c => /^Name(?:\s|$)/i.test(c));
      const ri = cells.findIndex(c => /^(?:Position|Title|Principal Occupation)/i.test(c));
      const si = cells.findIndex(c => /^Director\s*Since/i.test(c));
      if (ni >= 0 && (ri >= 0 || si >= 0)) {
        nameIndex = ni; roleIndex = ri; sinceIndex = si;
        ageIndex = cells.findIndex(c => /^Age$/i.test(c));
        continue;
      }
      if (nameIndex < 0) continue;
      const role = roleIndex >= 0 ? cells[roleIndex] ?? "" : "Director";
      if (!/\bDirector\b(?!\s+(?:of|for)\b)|\bChair(?:man|woman|person)?(?:\s+of (?:the )?Board)?\b/i.test(role)) continue;
      const name = personName(cells[nameIndex] ?? "");
      if (!name || result.some(m => m.name.toLowerCase() === name.toLowerCase())) continue;
      const rawAge = ageIndex >= 0 ? cells[ageIndex] : "";
      const age = /^\d{2,3}$/.test(rawAge ?? "") ? Number(rawAge) : null;
      const parsed = member(name, role, age != null && age >= 18 && age <= 110 ? age : null);
      const since = sinceIndex >= 0 ? Number(cells[sinceIndex]) : NaN;
      if (Number.isInteger(since) && since >= 1900 && since <= new Date().getUTCFullYear()) parsed.directorSince = since;
      if (/\bindependent\b/i.test(role)) parsed.isIndependent = true;
      result.push(parsed);
    }
  });
  return result;
}

/** Scope names to the board section, excluding executives, trustees and committee lists. */
export function parseOfficialBoardRoster(html: string): Member[] {
  const $ = cheerio.load(html);
  $("script,style,nav,footer,header").remove();
  const members: Member[] = [];
  let boardLevel: number | null = null;
  $("h1,h2,h3,h4,h5,h6,p,[class*='person_name'],[class*='person-name'],[class*='PersonName'],[class*='team-name']").each((_, el) => {
    const value = text($(el).text());
    const tag = el.tagName.toLowerCase();
    const level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : null;
    if (level != null && /^(?:(?:Our|The)\s+|[\p{L} .'-]+\s+)?Board (?:of Directors|Members)$/iu.test(value)) {
      boardLevel = level;
      return;
    }
    if (boardLevel == null) return;
    if (level != null && (level <= boardLevel || /\b(?:Trustees|Committees?|Executives?|Governance Documents)\b/i.test(value))) {
      boardLevel = null;
      return;
    }
    const name = personName(value);
    if (!name || members.some(m => m.name === name)) return;
    members.push(member(name, "Director"));
  });
  return members;
}
