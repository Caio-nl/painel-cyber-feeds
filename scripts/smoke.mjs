// Teste de ponta a ponta do build.mjs sem rede: troca o fetch por respostas simuladas e confere o feeds.json.
// Uso: node scripts/smoke.mjs   (sai com erro se algo falhar)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const { sources } = JSON.parse(fs.readFileSync(path.join(here, "..", "sources.json"), "utf8"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-"));
const prevPath = path.join(tmp, "previous.json"), outPath = path.join(tmp, "feeds.json");
const now = Date.now(), HOUR = 3600000;
const [failing, redirecting] = [sources[0], sources[1]];

// Execução anterior de 1 h atrás, com 1 item da fonte que vai falhar (tem que ser reaproveitado).
fs.writeFileSync(prevPath, JSON.stringify({ v: 1, generated: new Date(now - HOUR).toISOString(), status: {},
  items: { [failing.tab]: [{ s: failing.tag, t: "Item da execução anterior", u: `https://${failing.site}/anterior`, at: now - 2 * HOUR }] },
  recent: { [failing.tag]: [now - 2 * HOUR] } }));

const rss = src => `<?xml version="1.0"?><rss><channel><title>${src.tag}</title>
<item><title>Bom: ${src.tag} CVE-2026-1234 exploited</title><link>https://${src.site}/bom</link><pubDate>${new Date(now - HOUR).toUTCString()}</pubDate></item>
<item><title>Link de outro domínio</title><link>https://evil.example/${src.site}</link><pubDate>${new Date(now - HOUR).toUTCString()}</pubDate></item>
<item><title>Link http</title><link>http://${src.site}/http</link><pubDate>${new Date(now - HOUR).toUTCString()}</pubDate></item>
<item><title>Data no futuro distante</title><link>https://${src.site}/futuro</link><pubDate>${new Date(now + 72 * HOUR).toUTCString()}</pubDate></item>
<item><title>Ocul\u202Eto</title><link>https://${src.site}/bidi</link><pubDate>${new Date(now - 3 * HOUR).toUTCString()}</pubDate></item>
</channel></rss>`;

globalThis.fetch = async url => {
  const u = String(url);
  if (u === failing.url) return new Response("erro", { status: 500 });
  if (u === redirecting.url) return new Response(null, { status: 302, headers: { location: "https://evil.example/feed" } });
  const src = sources.find(s => s.url === u);
  if (!src) throw new Error("fetch inesperado: " + u);
  return new Response(rss(src), { status: 200 });
};

process.argv = [process.argv[0], "build.mjs", path.join(here, "..", "sources.json"), prevPath, outPath];
await import(pathToFileURL(path.join(here, "build.mjs")).href);

let fail = 0;
const check = (name, ok) => { if (!ok) fail++; console.log((ok ? "ok   " : "FALHA") + " " + name); };
const d = JSON.parse(fs.readFileSync(outPath, "utf8"));
const all = Object.entries(d.items).flatMap(([tab, list]) => list.map(x => ({ ...x, tab })));
const bySrc = Object.fromEntries(sources.map(s => [s.tag, s]));

check("formato v1 com 3 abas", d.v === 1 && ["news", "br", "intel"].every(t => Array.isArray(d.items[t])));
check("tamanho abaixo de 300 KB", fs.statSync(outPath).size < 300 * 1024);
check("toda fonte saudável trouxe o item bom", sources.filter(s => s !== failing && s !== redirecting).every(s => all.some(x => x.s === s.tag && x.u === `https://${s.site}/bom`)));
check("só links https do domínio da fonte", all.every(x => { const s = bySrc[x.s], h = new URL(x.u).hostname; return s && x.u.startsWith("https://") && (h === s.site || h.endsWith("." + s.site)); }));
check("cada item na aba da sua fonte", all.every(x => bySrc[x.s] && bySrc[x.s].tab === x.tab));
check("descartou outro domínio, http e futuro distante", !all.some(x => /evil\.example|^http:|\/futuro$/.test(x.u)));
check("removeu caractere de direção (RLO)", all.filter(x => x.u.endsWith("/bidi")).every(x => !/[\u202A-\u202E\u2066-\u2069\u200B-\u200F]/.test(x.t)));
check("fonte com HTTP 500 marcada e reaproveitada", d.status[failing.tag].ok === false && d.status[failing.tag].reused === true && all.some(x => x.s === failing.tag && x.u.endsWith("/anterior")));
check("redirecionamento para fora recusado", d.status[redirecting.tag].ok === false && /redirecionamento/.test(d.status[redirecting.tag].error));
check("ordenado do mais novo para o mais velho", Object.values(d.items).every(l => l.every((x, i) => !i || l[i - 1].at >= x.at)));

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? fail + " falha(s)" : "todos passaram");
process.exit(fail ? 1 : 0);
