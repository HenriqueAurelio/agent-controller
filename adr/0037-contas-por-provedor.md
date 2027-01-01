# 0037 — Várias contas por provedor, com o uso à vista e a troca no meio da conversa

- **Status:** Aceita
- **Data:** 2027-01-01
- **Relacionada:** [ADR 0036](0036-orquestrador-nao-ide.md) (o que o app responde), [ADR 0030](0030-sessao-retoma-a-conversa.md) (retomar a conversa)

## Contexto

Quem tem duas contas do Claude separa cada uma numa pasta (`CLAUDE_CONFIG_DIR`) e num alias. O app só sabia disso pelo campo "Comando": não mostrava quanto restava em cada conta, e quando uma esgotava a pessoa tinha de copiar a conversa à mão para seguir na outra.

## Decisão

- **Uma conta é uma pasta de configuração do agente** (`~/.claude`, `~/.claude-*`, `~/.codex`, `~/.codex-*`), passada ao processo por `CLAUDE_CONFIG_DIR` ou `CODEX_HOME`. O app acha as que existem e cria novas. O login é sempre feito no próprio agente: **o app não lê, não copia e não guarda credencial**; só confere se o arquivo de login existe.
- **O uso vem do próprio agente.** No Claude Code, da linha de status que ele chama a cada resposta (`rate_limits`), ligada por parâmetro; a linha de status da pessoa, se houver, continua rodando. No Codex, do arquivo da conversa. Nenhuma chamada de rede é feita para saber o uso, e por isso ele só aparece depois da primeira resposta de uma conta.
- **Vale a conta que o agente usa de fato.** Um alias pode escolher outra pasta: o app a descobre pelo caminho do arquivo da conversa e corrige o que mostra.
- **Trocar de conta leva a conversa junto.** O app para o agente, copia o arquivo da conversa para a pasta da outra conta e retoma. A conversa original fica onde estava.
- **Esgotou:** o padrão é avisar e oferecer a conta com mais folga, a um clique. Seguir sozinho é escolha da pessoa e só usa contas que ela marcou como reserva.
- **A conversa copiada conta uma vez** nos gastos de tokens.

## Alternativas consideradas

- **Consultar o uso na API do provedor com o token do login.** Mostraria o uso sem abrir sessão, mas exigiria ler a credencial e usar um endereço não documentado.
- **Trocar o login dentro da mesma pasta.** Duas sessões abertas ao mesmo tempo, uma em cada conta, deixariam de ser possíveis.
- **Trocar de conta sozinho por padrão.** Gastaria uma conta (a do trabalho, por exemplo) sem a pessoa saber.

## Consequências

- Não dá para levar a conversa de um provedor a outro: a troca é entre contas do mesmo agente.
- Mudar o formato da linha de status ou do arquivo do agente tira o uso da tela, mas não impede a sessão de rodar.
- Os termos de cada provedor sobre usar mais de uma conta são responsabilidade de quem usa; a tela de contas lembra isso.
