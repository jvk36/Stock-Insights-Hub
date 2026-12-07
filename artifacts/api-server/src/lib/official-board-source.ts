import * as cheerio from "cheerio";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { parseOfficialBoardRoster } from "./board-roster-parser";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16],
  ["192.0.0.0", 24], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(address, prefix, "ipv4");
blocked.addSubnet("::", 128, "ipv6");
blocked.addSubnet("::1", 128, "ipv6");
blocked.addSubnet("fc00::", 7, "ipv6");
blocked.addSubnet("fe80::", 10, "ipv6");
blocked.addSubnet("ff00::", 8, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (!family || address.toLowerCase().startsWith("::ffff:")) return false;
  // Do not put the mapped-IPv4 /96 in BlockList: Node also matches normal
  // public IPv4 addresses against that IPv6 subnet.
  return !blocked.check(address, family === 6 ? "ipv6" : "ipv4");
}

export function officialUrl(raw: string, root: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password || isIP(url.hostname)) return null;
    if (url.hostname !== root && !url.hostname.endsWith(`.${root}`)) return null;
    url.hash = "";
    return url;
  } catch { return null; }
}

async function fetchOfficialPage(raw: string, root: string): Promise<{ html: string; url: string } | null> {
  let url = officialUrl(raw, root);
  for (let redirects = 0; url && redirects <= 3; redirects++) {
    const addresses = await lookup(url.hostname, { all: true });
    if (!addresses.length || addresses.some(a => !isPublicAddress(a.address))) return null;
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(6_000), headers: { "User-Agent": "Stock Research Platform public governance research" } });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return null;
      url = officialUrl(new URL(location, url).href, root);
      continue;
    }
    if (!response.ok || !/text\/html/i.test(response.headers.get("content-type") ?? "")) return null;
    if (Number(response.headers.get("content-length") ?? 0) > 3_000_000) return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 3_000_000) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return { html: Buffer.concat(chunks).toString("utf8"), url: url.href };
  }
  return null;
}

export async function findOfficialBoard(website: string | undefined) {
  if (!website) return null;
  let root: string;
  try { root = new URL(website).hostname.replace(/^www\./i, ""); } catch { return null; }
  if (!root.includes(".") || isIP(root)) return null;
  const origin = `https://${root}`;
  const queue = [
    website.replace(/^http:/, "https:"),
    `${origin}/company`,
    `${origin}/corporate-governance`,
    `https://ir.${root}/leadership/default.aspx`,
    `https://investor.${root}/leadership-governance/default.aspx`,
  ];
  const seen = new Set<string>();
  // Bounded discovery, never a general-purpose crawler or third-party search.
  while (queue.length && seen.size < 7) {
    const raw = queue.shift()!;
    if (seen.has(raw) || !officialUrl(raw, root)) continue;
    seen.add(raw);
    const page = await fetchOfficialPage(raw, root).catch(() => null);
    if (!page) continue; // Bot-protection responses are not governance evidence.
    const members = parseOfficialBoardRoster(page.html);
    if (members.length >= 2) return { members, url: page.url };
    const $ = cheerio.load(page.html);
    const links: string[] = [];
    $("a[href]").each((_, a) => {
      const href = $(a).attr("href");
      if (!href || !/\b(board|governance|leadership|investors?|investor relations|company)\b/i.test(`${$(a).text()} ${href.replace(/[-_/]/g, " ")}`)) return;
      try {
        const next = officialUrl(new URL(href, page.url).href, root);
        if (next && !/\.(?:pdf|jpg|png)$/i.test(next.pathname)) links.push(next.href);
      } catch { /* Ignore malformed links. */ }
    });
    queue.unshift(...links.filter(link => !seen.has(link)).slice(0, 5));
  }
  return null;
}
