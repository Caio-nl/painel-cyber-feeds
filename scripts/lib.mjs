// Parse de RSS e Atom sem DOM e sem dependências: expressões regulares, como no widget.
// Nada de parser XML: entidades externas e "billion laughs" não têm como acontecer aqui.

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", deg: "°", middot: "·", bull: "•", times: "×", shy: "" };
export const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
  if (e[0] === "#") { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
});
const strip = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]*>/g, " ");
// Caracteres de controle, invisíveis e de direção (RLO, LRI, zero-width), que serviriam para disfarçar um título.
export const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB]/g;
export const clean = raw => { let s = decode(strip(raw || "")); s = strip(s); if (/&(#x?[0-9a-f]+|[a-z]+);/i.test(s)) s = decode(s); return s.replace(HIDDEN, "").replace(/\s+/g, " ").trim(); };

// Link aceito só com https, sem usuário@, sem espaço, porta 443 e host igual ao domínio da fonte ou subdomínio dele.
export const safeLink = (u, site) => {
  const m = /^https:\/\/([a-z0-9.-]+)(?::443)?(?:[\/?#][^\s"'<>\\]*)?$/i.exec(u || "");
  if (!m) return "";
  const host = m[1].toLowerCase().replace(/\.$/, "");
  return host === site || host.endsWith("." + site) ? u : "";
};

const tagText = (block, names) => { for (const n of names) { const m = block.match(new RegExp("<" + n + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + n + ">", "i")); if (m) return m[1]; } return ""; };
const HTTPS = /^https:\/\/[^\s\/?#]+/i;
const linkOf = block => {
  const rss = clean(tagText(block, ["link"]));
  if (HTTPS.test(rss)) return rss;
  for (const m of block.matchAll(/<link\b([^>]*)>/gi)) {
    const rel = (m[1].match(/\brel\s*=\s*["']([^"']*)["']/i) || [])[1], href = (m[1].match(/\bhref\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (href && (!rel || rel === "alternate") && HTTPS.test(decode(href).trim())) return decode(href).trim();
  }
  const guid = clean(tagText(block, ["guid", "id"]));
  return HTTPS.test(guid) ? guid : "";
};

// Urgente: o título fala em exploração ativa ou dia zero (inglês ou português). Só o título conta.
export const URGENT = /(^|[^\p{L}])(exploit(s|ed|ing|ation)?|explorad[ao]s?|exploração|zero[- ]?day|0[- ]?day|dia zero|in the wild)(?![\p{L}])/iu;
export const CVE = /CVE-\d{4}-\d{4,7}/gi;

// Itens de um feed: { t: título, u: link, at: data em ms, c: CVEs (até 3), x: 1 se urgente }.
export const parseFeed = (xml, src) => {
  const out = [];
  for (const block of xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || []) {
    let t = clean(tagText(block, ["title"]));
    const u = safeLink(linkOf(block), src.site);
    const at = Date.parse(clean(tagText(block, ["pubDate", "published", "updated", "dc:date"]))) || 0;
    if (src.site === "isc.sans.edu") { if (/^ISC Stormcast/i.test(t)) continue; t = t.replace(/,\s*\((Mon|Tue|Wed|Thu|Fri|Sat|Sun)[^)]*\)\s*$/, "").trim(); }
    const body = tagText(block, ["description", "summary", "content:encoded", "content"]);
    const c = [...new Set(((t + " " + body).match(CVE) || []).map(x => x.toUpperCase()))].slice(0, 3);
    if (t && u && u.length <= 400) out.push({ t: t.slice(0, 200), u, at, ...(c.length ? { c } : {}), ...(URGENT.test(t) ? { x: 1 } : {}) });
  }
  return out.sort((a, b) => b.at - a.at);
};
