// Testes das defesas do agregador. Uso: node scripts/test.mjs
import { safeLink, clean, parseFeed, URGENT } from "./lib.mjs";

let fail = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log((ok ? "ok   " : "FALHA") + " " + name + (ok ? "" : " -> " + JSON.stringify(got))); };

// Links: só https, só o domínio da fonte (ou subdomínio), sem usuário@, sem porta estranha, sem espaço.
const site = "krebsonsecurity.com";
check("link do próprio domínio", safeLink("https://krebsonsecurity.com/2026/12/x/", site), "https://krebsonsecurity.com/2026/12/x/");
check("subdomínio", safeLink("https://www.krebsonsecurity.com/a", site), "https://www.krebsonsecurity.com/a");
check("http recusado", safeLink("http://krebsonsecurity.com/a", site), "");
check("outro domínio", safeLink("https://evil.com/krebsonsecurity.com", site), "");
check("domínio parecido", safeLink("https://evilkrebsonsecurity.com/a", site), "");
check("sufixo enganoso", safeLink("https://krebsonsecurity.com.evil.com/a", site), "");
check("usuário@", safeLink("https://krebsonsecurity.com@evil.com/a", site), "");
check("porta 8443", safeLink("https://krebsonsecurity.com:8443/a", site), "");
check("javascript:", safeLink("javascript:alert(1)", site), "");
check("barra invertida", safeLink("https://krebsonsecurity.com\\@evil.com", site), "");

// Títulos: entidades decodificadas, HTML e caracteres ocultos removidos.
check("entidades", clean("Tom &amp; Jerry &#8217;s &lt;b&gt;"), "Tom & Jerry ’s");
check("bidi RLO some", clean("invoice\u202Etxt.exe"), "invoicetxt.exe");
check("zero-width some", clean("Mi\u200Bcro\u200Dsoft"), "Microsoft");
check("CDATA com tag", clean("<![CDATA[<b>Alerta</b> crítico]]>"), "Alerta crítico");

// Urgente: só exploração ativa e dia zero, em inglês e português.
check("exploited", URGENT.test("Cisco flaw exploited in attacks"), true);
check("explorada", URGENT.test("Falha no FortiWeb é explorada"), true);
check("zero-day", URGENT.test("Chrome zero-day patched"), true);
check("exploration não conta", URGENT.test("Space exploration news"), false);

// Feed: só o item bom fica; CVE e urgente extraídos.
const xml = `<rss><channel>
<item><title>Bom: CVE-2026-1234 exploited</title><link>https://krebsonsecurity.com/a</link><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Link de outro site</title><link>https://evil.com/a</link></item>
<item><title></title><link>https://krebsonsecurity.com/b</link></item>
<item><title>Sem https</title><link>http://krebsonsecurity.com/c</link></item>
</channel></rss>`;
const items = parseFeed(xml, { site });
check("feed: 1 item", items.length, 1);
check("feed: CVE", items[0] && items[0].c, ["CVE-2026-1234"]);
check("feed: urgente", items[0] && items[0].x, 1);
const atom = `<feed><entry><title>Atom ok</title><link rel="alternate" href="https://krebsonsecurity.com/d"/><updated>2026-12-17T10:00:00Z</updated></entry></feed>`;
check("atom", parseFeed(atom, { site }).map(x => x.u), ["https://krebsonsecurity.com/d"]);

console.log(fail ? fail + " falha(s)" : "todos passaram");
process.exit(fail ? 1 : 0);
