# 0042 — O app instala o que ele precisa, quando precisa

- **Status:** Aceita
- **Data:** 2027-01-01
- **Relacionadas:** [ADR 0039](0039-sessoes-no-celular.md) (celular) e [ADR 0041](0041-conectar-conta-pelo-app.md) (conectar conta)

## Contexto

Quem não conhece terminal não deveria sair do app para instalar outro programa. O acesso de longe depende do Tailscale, e o painel de mudanças, do git. Os agentes já são instalados por **Conectar conta**.

## Decisão

- **Um botão no lugar em que o programa faz falta:** Tailscale em Preferências → Celular, git no painel de mudanças. Nada é instalado sem o clique, e o sistema pede a permissão de administrador na janela dele.
- **Windows: `winget`.** Vem com o sistema, traz a versão atual do pacote oficial e confere o hash. **Linux: `pkexec`** com o instalador oficial do Tailscale, ou com o `apt-get` para o git. O pacote `.deb` passa a depender do git.
- **O login do Tailscale é o dele** (`tailscale login`): o app abre a página que ele indica, só em `login.tailscale.com`, e não guarda nada.
- **O celular** instala o app pela loja; a janela mostra um código QR para isso.

## Alternativas consideradas

- **Pôr tudo dentro do nosso instalador.** O pacote do Tailscale tem mais de 160 MB, envelheceria a cada versão nossa, e todos pagariam o preço, com pedido de administrador, mesmo sem usar o celular.
- **Embutir o Tailscale como biblioteca (`tsnet`).** Dispensaria a instalação no computador, mas não no celular, e traria um binário nosso em Go para manter.
- **Publicar na internet (Tailscale Funnel ou outro túnel).** Dispensaria o app no celular, mas deixaria à vista de todos um servidor que roda comandos no computador.

## Consequências

- Sem `winget` (Windows antigo) ou sem `pkexec`, o app diz que não conseguiu e leva ao site.
- O instalador do Tailscale para Linux é um script baixado na hora e roda como administrador: confia-se nele como em quem faz o programa.
