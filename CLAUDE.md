# painel-cyber-feeds

- Antes de dizer que terminou, rode `bash scripts/check.sh` e mostre a saída. O CI roda o mesmo script em todo push.
- O widget do iPhone que lê o `feeds.json` fica em outro repositório (privado), com a própria lista de fontes e
  domínios. Fonte nova ou trocada precisa entrar nos dois lugares, senão o widget descarta os itens dela.
- O formato do `feeds.json` (`v: 1`, campos `s`, `t`, `u`, `at`) é o contrato com o widget. Mudar o formato quebra
  o widget já instalado, então só com `v` novo e o widget atualizado antes.
- Este repositório é público: nada de dado pessoal, chave ou nome de cliente, nem em mensagem de commit.
