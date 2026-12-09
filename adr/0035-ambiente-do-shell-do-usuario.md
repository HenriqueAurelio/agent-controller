# 0035 — O app lê o ambiente do shell do usuário

- **Status:** Aceita
- **Data:** 2026-12-09
- **Complementa:** [ADR 0011](0011-perfis-de-agente.md) (o agente abre direto, sem shell) e [ADR 0013](0013-comando-do-usuario-no-lugar-do-agente.md) (o comando do usuário roda no shell).

## Contexto

Um processo herda as variáveis de quem o iniciou. No Linux, aberto pelo menu, o app herda as da sessão gráfica, que nunca leu o `.bashrc` nem o `.zshrc`: é lá que o nvm, o sdkman, o bun, o go e o pyenv põem as suas pastas no `PATH`. O Claude Code aberto pelo app não achava o `node` do nvm nem o `java` do sdkman, que no terminal estavam lá; se o próprio `claude` veio pelo npm do nvm, o app dizia que ele não estava instalado.

No Windows, o app herda as variáveis que o Explorer tinha quando ele abriu: falta o que o perfil do PowerShell define e o que foi instalado depois.

Foi sugerido abrir cada agente pelo shell interativo (`$SHELL -i -c 'claude …'`), como já faz o comando do usuário. Isso resolve só o agente: a detecção ("não instalado"), o git, o `gh`, as verificações e a preparação das cópias continuariam com o ambiente do menu. E cada sessão pagaria o tempo do perfil (o nvm sozinho leva de 0,5 a 1 s), sofreria com perfis que abrem o tmux, fazem `exec zsh` ou perguntam algo ao iniciar, e no Windows manteria um PowerShell vivo (dezenas de MB) como pai de cada agente, contra a [ADR 0009](0009-meta-de-consumo-de-recursos.md).

## Decisão

- Ao abrir, **uma vez**, o app pede ao shell do usuário, iniciado como o terminal o inicia, que imprima as suas variáveis, e as põe no `process.env` do processo principal. Tudo o que o app inicia herda dali.
  - **Linux:** `$SHELL -i -c` (o mesmo `-i` da ADR 0013, que lê o `.bashrc` ou o `.zshrc`), sem terminal, numa sessão própria. As variáveis saem por `env -0` entre dois marcadores, para que o texto que o perfil imprime não atrapalhe.
  - **Windows:** primeiro o `PATH` que o Windows guarda agora (máquina e usuário, do registro), como um terminal novo receberia; depois o PowerShell com o perfil imprime as variáveis.
- Só quando falta: no Linux, quando o app empacotado **não** veio de um terminal (a cópia que se solta do terminal já tem o ambiente dele); no Windows, sempre que empacotado. Em desenvolvimento e nos testes, nunca.
- O app espera a leitura junto com o `whenReady` do Electron, com prazo de **10 s**. Sem resposta, ou com erro, segue com o ambiente que tinha (no Windows, ao menos com o `PATH` do registro) e registra o motivo.
- Ficam de fora as variáveis do próprio shell (`SHLVL`, `PWD`, `_`, prompt, tamanho do terminal), as do app (as mesmas que `buildChildEnv` já tira) e o `PSModulePath`, que o PowerShell 7 define e quebra o Windows PowerShell 5.1.
- Quando a janela de nova sessão procura os agentes de novo e um deles não foi encontrado, o ambiente é lido outra vez (no máximo a cada 30 s): um agente instalado com o app aberto aparece sem reiniciar.
- O agente continua sendo aberto **direto, sem shell** (ADR 0011). Para aliases e funções, vale o comando do usuário (ADR 0013).

## Alternativas consideradas

- **Abrir todo agente pelo shell interativo.** Descartada pelos motivos do contexto: resolve só o agente, custa tempo em cada sessão e memória no Windows.
- **Shell de login (`-l`).** No bash, um shell de login lê o `.bash_profile` ou o `.profile` e não o `.bashrc`, onde o nvm e o sdkman se instalam. O terminal do usuário abre um shell interativo, não de login; o app faz o mesmo.
- **Ler o ambiente em segundo plano, sem esperar.** A janela abriria antes, mas uma sessão restaurada poderia iniciar o agente sem o ambiente. O perfil comum leva menos de um segundo, e a leitura corre em paralelo com o Electron ficando pronto.

## Consequências

- A abertura pelo menu leva o tempo de o perfil carregar, em paralelo com o Electron. Não há processo a mais depois disso.
- O ambiente é o de quando o app abriu. Uma variável mudada no perfil depois só vale ao reabrir (ou, para um agente que faltava, na nova detecção).
- O que muda por pasta (direnv, mise, troca do `.nvmrc` ao entrar na pasta) depende do prompt do shell e fica de fora; o comando do usuário continua servindo para isso.
- `resolveCli` (gh e glab no Windows) passa a ler o `PATH` do registro pelo mesmo módulo.

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Um perfil lento ou travado atrasa a abertura. | Prazo de 10 s; depois disso o shell é encerrado (com a árvore de processos) e o app segue sem ele. |
| O perfil imprime texto, pergunta algo ou abre o tmux. | Sem terminal e com a entrada fechada, o que ele pergunta recebe fim de arquivo; o tmux não abre sem terminal. O texto fica fora dos marcadores. |
| Uma variável do shell atrapalha os processos do app. | Só as do usuário entram; as do shell e as do app ficam de fora. |
| `SHELL` aponta para um shell que não entende a linha (nu, xonsh). | Sem os marcadores, o app segue com o ambiente que tinha, como antes desta decisão. |
