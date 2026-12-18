// Testa feeds candidatos do jeito que o build.mjs vai baixá-los (mesmo User-Agent, mesmo parse), sem gravar nada.
// Uso: node scripts/probe.mjs probe/br.json   (no GitHub Actions: workflow "Testar feeds", à mão)
// Para cada endereço: caminho dos redirecionamentos, status, tamanho, itens válidos (link https do domínio final),
// data do item mais recente e os 5 títulos mais novos, para julgar se o feed é mesmo de segurança.
import fs from "node:fs";
import { parseFeed } from "./lib.mjs";

const { candidates } = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const MAX = 8 * 1024 * 1024, DAY = 86400000, now = Date.now();
const base = host => host.replace(/^www\./, "");

async function get(url) {
  const chain = [];
  for (let hop = 0; hop < 5; hop++) {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(url, { redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": "painel-cyber-feeds/1.0", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" } });
      chain.push(r.status + " " + url);
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { url = new URL(r.headers.get("location"), url).href; continue; }
      const buf = Buffer.from(await r.arrayBuffer());
      return { status: r.status, final: url, chain, bytes: buf.length, text: buf.length <= MAX ? buf.toString("utf8") : "", type: r.headers.get("content-type") || "" };
    } catch (e) { return { status: 0, final: url, chain, error: String(e.message || e).slice(0, 100) }; }
    finally { clearTimeout(timer); }
  }
  return { status: 0, final: url, chain, error: "redirecionamentos demais" };
}

const rows = [];
for (const c of candidates) for (const url of c.urls) {
  const r = await get(url);
  const site = base(new URL(r.final).hostname), sameSite = base(new URL(url).hostname) === site || site.endsWith("." + base(new URL(url).hostname)) || base(new URL(url).hostname).endsWith("." + site);
  const items = r.status === 200 && r.text ? parseFeed(r.text, { site, tag: c.tag }) : [];
  const latest = items.length ? Math.max(...items.map(x => x.at)) : 0, ageDays = latest ? Math.floor((now - latest) / DAY) : null;
  const ok = r.status === 200 && r.bytes <= MAX && items.length >= 5 && ageDays !== null && ageDays <= 14;
  rows.push({ tag: c.tag, url, ok, status: r.status, error: r.error, redirects: r.chain.length - 1, sameSite, final: r.final, site,
    kb: Math.round((r.bytes || 0) / 1024), type: r.type, items: items.length, ageDays, titles: items.slice(0, 5).map(x => x.t.slice(0, 110)) });
}

for (const x of rows) {
  console.log((x.ok ? "PASSOU " : "falhou ") + x.tag + " | " + x.url);
  console.log("   status " + x.status + (x.error ? " (" + x.error + ")" : "") + ", " + x.kb + " KB, " + x.items + " itens válidos, mais novo há " + (x.ageDays ?? "—") + " dias" +
    (x.redirects ? ", " + x.redirects + " redirecionamento(s) para " + x.final + (x.sameSite ? " (mesmo domínio)" : " (OUTRO domínio)") : "") + (x.type ? ", " + x.type.split(";")[0] : ""));
  for (const t of x.titles) console.log("     - " + t);
}
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "| Fonte | Feed | Status | KB | Itens | Mais novo (dias) | Final |\n|---|---|---|---|---|---|---|\n" +
  rows.map(x => `| ${x.ok ? "✅" : "❌"} ${x.tag} | ${x.url} | ${x.status || x.error} | ${x.kb} | ${x.items} | ${x.ageDays ?? "—"} | ${x.redirects ? x.final : ""} |`).join("\n") + "\n");
