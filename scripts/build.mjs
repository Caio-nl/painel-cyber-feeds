// Monta feeds.json: baixa cada feed de sources.json, limpa e valida os itens e junta tudo num arquivo pequeno.
// Uso: node scripts/build.mjs sources.json previous.json feeds.json
// Sem dependências: só Node (fetch nativo). Se uma fonte falha, reaproveita os itens dela da execução anterior.
import fs from "node:fs";
import { parseFeed } from "./lib.mjs";

const [srcPath, prevPath, outPath] = process.argv.slice(2);
const HOUR = 3600000, now = Date.now();
const PER_SOURCE = 12, KEEP_DAYS = 8, MAX_DOWNLOAD = 8 * 1024 * 1024, MAX_OUTPUT = 300 * 1024, TIMEOUT = 20000;
const TABS = ["news", "br", "intel"];

const { sources } = JSON.parse(fs.readFileSync(srcPath, "utf8"));
let previous = {};
try { previous = JSON.parse(fs.readFileSync(prevPath, "utf8")); } catch { previous = {}; }

// Valida a lista de fontes antes de qualquer download.
for (const s of sources) {
  if (!TABS.includes(s.tab) || !/^https:\/\//.test(s.url) || !/^[a-z0-9.-]+$/.test(s.site) || !s.tag) throw new Error("fonte inválida: " + JSON.stringify(s));
}

// Redirecionamento só para o mesmo host do feed ou para o domínio da fonte, até 3 vezes.
const allowedHop = (from, to, site) => { const h = to.hostname; return to.protocol === "https:" && (h === from.hostname || h === site || h.endsWith("." + site)); };
async function download(src) {
  let url = new URL(src.url);
  for (let hop = 0; hop < 4; hop++) {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), TIMEOUT);
    try {
      const r = await fetch(url, { redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": "painel-cyber-feeds/1.0", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" } });
      if (r.status >= 300 && r.status < 400) {
        const next = new URL(r.headers.get("location") || "", url);
        if (!allowedHop(new URL(src.url), next, src.site)) throw new Error("redirecionamento para fora: " + next.hostname);
        url = next; continue;
      }
      if (!r.ok) throw new Error("HTTP " + r.status);
      const reader = r.body.getReader(), parts = []; let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_DOWNLOAD) { ctrl.abort(); throw new Error("maior que 8 MB"); } parts.push(value); }
      return { text: Buffer.concat(parts).toString("utf8"), bytes: size };
    } finally { clearTimeout(timer); }
  }
  throw new Error("redirecionamentos demais");
}

const results = await Promise.allSettled(sources.map(download));
const items = Object.fromEntries(TABS.map(t => [t, []])), recent = {}, status = {};
const prevItems = TABS.flatMap(t => (previous.items || {})[t] || []), prevFresh = now - Date.parse(previous.generated || 0) < 72 * HOUR;
let okCount = 0;

sources.forEach((src, i) => {
  const r = results[i];
  if (r.status === "fulfilled") {
    // Data no futuro distante não sobe para o topo: acima de 1 dia é descartada, até 1 dia vira "agora".
    const list = parseFeed(r.value.text, src).filter(x => x.at <= now + 24 * HOUR).map(x => (x.at > now ? { ...x, at: now } : x));
    if (!list.length) { status[src.tag] = { tab: src.tab, ok: false, error: "nenhum item válido", bytes: r.value.bytes }; }
    else {
      okCount++;
      status[src.tag] = { tab: src.tab, ok: true, items: list.length, bytes: r.value.bytes, latest: list[0].at };
      items[src.tab].push(...list.slice(0, PER_SOURCE).map(x => ({ s: src.tag, ...x })));
      recent[src.tag] = list.filter(x => x.at > now - KEEP_DAYS * 24 * HOUR).map(x => x.at).slice(0, 100);
      return;
    }
  } else {
    status[src.tag] = { tab: src.tab, ok: false, error: String(r.reason && r.reason.message || r.reason).slice(0, 120) };
  }
  // Falhou: usa os itens da execução anterior, se ela tiver menos de 3 dias.
  if (prevFresh) {
    items[src.tab].push(...prevItems.filter(x => x.s === src.tag));
    recent[src.tag] = ((previous.recent || {})[src.tag] || []).filter(at => at > now - KEEP_DAYS * 24 * HOUR);
    status[src.tag].reused = true;
  }
});

if (!okCount) { console.error("Todas as fontes falharam:", JSON.stringify(status)); process.exit(1); }
for (const t of TABS) items[t].sort((a, b) => b.at - a.at);

const out = JSON.stringify({ v: 1, generated: new Date(now).toISOString(), status, items, recent });
if (out.length > MAX_OUTPUT) { console.error("feeds.json passou de 300 KB:", out.length); process.exit(1); }
fs.writeFileSync(outPath, out);
for (const [tag, s] of Object.entries(status)) console.log((s.ok ? "ok   " : "FALHA") + " " + tag.padEnd(32) + (s.ok ? s.items + " itens, " + Math.round(s.bytes / 1024) + " KB" : s.error + (s.reused ? " (usou a anterior)" : "")));
console.log("feeds.json: " + Math.round(out.length / 1024) + " KB, " + TABS.map(t => t + " " + items[t].length).join(", "));
