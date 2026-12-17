# painel-cyber-feeds

Agregador de feeds RSS públicos de segurança da informação para o widget de iPhone "Painel Cyber".

A cada 30 minutos um GitHub Actions baixa as fontes de `sources.json`, limpa e valida os itens e grava um
arquivo pequeno, `feeds.json`, na branch `data`. O widget lê só esse arquivo:

    https://raw.githubusercontent.com/Caio-nl/painel-cyber-feeds/data/feeds.json

## Por que existe
O widget aceita no máximo 8 sites e 512 KB por resposta. Com o agregador ele lê 1 site só, e as fontes
podem ser quantas forem, inclusive feeds grandes (Cisco Talos, Google Threat Intelligence, Microsoft).

## O que tem aqui
- `sources.json`: as fontes, a aba de cada uma (news, br, intel) e o domínio aceito nos links.
- `scripts/lib.mjs`: parse de RSS e Atom sem parser XML (expressões regulares), limpeza dos títulos, CVEs e
  marca de urgente (exploração ativa ou dia zero).
- `scripts/build.mjs`: baixa as fontes e monta o `feeds.json`.
- `scripts/test.mjs`: testes das defesas.
- `.github/workflows/feeds.yml`: o agendamento.

Só manchetes públicas e links: nenhum dado pessoal, nenhuma chave, nenhum segredo.

## Segurança
- O workflow roda só no horário agendado ou à mão. Não roda em pull request, então um fork não executa nada aqui.
- Nenhuma action de terceiros, nem `actions/checkout`: só git e o Node que já vêm no runner. Sem dependências npm.
- O token do workflow só escreve neste repositório, e só no job que grava o arquivo.
- Cada fonte só aceita links https do próprio domínio (sem `usuário@`, sem porta diferente de 443). Títulos
  perdem caracteres de controle, invisíveis e de direção (RLO, zero-width). Datas mais de 1 dia no futuro
  são descartadas. Downloads acima de 8 MB, redirecionamentos para outro domínio e saída acima de 300 KB
  são recusados.
- O widget refaz essas checagens e tem a própria lista de fontes e domínios: fonte ou link fora dela é
  descartado, mesmo que alguém altere este repositório.
- Se uma fonte falha, a anterior é reaproveitada por até 3 dias e o motivo fica em `status` no `feeds.json`.
- Commits locais passam pelo gitleaks (`.githooks/pre-commit`; ative com `git config core.hooksPath .githooks`).

## Rodar localmente
    node scripts/test.mjs
    echo '{}' > previous.json
    node scripts/build.mjs sources.json previous.json feeds.json

## Adicionar ou trocar fonte
1. Teste o feed com curl (precisa responder 200, ter itens com links https do domínio da fonte).
2. Inclua em `sources.json` e na lista `SOURCES` do widget (no repositório privado do widget).
