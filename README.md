# Aurelium

Um app desktop que reúne sessões de **Claude Code** e **Codex** em uma janela só, avisa quando um agente termina ou precisa de você, e mostra o que ele alterou no código.

Para uma visão consolidada das funcionalidades e dos fluxos de uso, veja o [Guia de funcionalidades](docs/guia-de-funcionalidades.md) (também disponível em [HTML](docs/guia-de-funcionalidades.html)).

Para gerar, instalar e testar uma versão local empacotada no Windows ou Linux, siga o [guia de instalação e teste local](docs/instalacao-e-teste-local.md).

- Windows e Linux.
- Cada sessão é um terminal de verdade: o agente roda nele como rodaria no seu terminal.
- O app não altera a configuração de nenhum agente: os avisos são ligados por parâmetro, na hora de abrir.

## A ideia do projeto

Quem trabalha com agentes de código vive entre muitas janelas e contas. O Aurelium é um **orquestrador de agentes**: um lugar leve que responde a quatro perguntas.

- **Quem está trabalhando?** Todos os agentes, de todos os projetos, numa lista, com o estado de cada um.
- **Quem precisa de mim?** Um aviso quando um agente termina ou pede permissão, respondido ali mesmo.
- **O que mudou?** O diff de cada sessão, com comentários que voltam ao agente, commit e PR.
- **Quanto ainda tenho?** O uso de cada conta de cada provedor.

Ele **não é uma IDE**: para escrever código à mão, use o seu editor. Cada agente roda no terminal dele, do jeito de sempre; o app não mexe na configuração deles; e tudo o que o app escreve no agente sai de um pedido seu ou de uma regra que você criou. O porquê está na [ADR 0036](adr/0036-orquestrador-nao-ide.md).

## Estado atual

**Pronto e em uso** (descrito em [Como usar](#como-usar)):

| Área | O que já existe |
|---|---|
| Sessões | Claude Code e Codex em terminais reais, grupos por repositório, comando próprio por sessão (aliases e funções do seu shell), pastas recentes e favoritas, arrastar pasta para abrir; painel geral com todas as sessões numa grade; quadro de tarefas (cartões que viram sessões e andam sozinhos pelas colunas); revisor automático (uma segunda sessão lê cada turno e devolve observações); fluxos entre sessões (regras "quando A terminar, mandar isto para B", com aprovação e limite de voltas) |
| Contas | Várias contas de cada provedor, com o uso de 5 horas e da semana à vista; quando uma esgota, a sessão continua em outra com a mesma conversa |
| Celular | As sessões no navegador do celular: conversa, mudanças, terminal, responder, permitir, criar sessão; continuam com a janela do computador fechada |
| Voz | Pedidos falados, no computador e no celular, mostrados antes de ir |
| Estado e avisos | Estado de cada sessão pelos sinais do próprio agente, notificação do sistema, contador de "aguardando" no título da janela, pedidos de permissão respondidos pela barra lateral ou pela notificação |
| Gastos | Tela de gastos de tokens: custo estimado e tokens por sessão (inclusive as fechadas), por tarefa, por modelo, por parte do trabalho (terminal, editar, ler, subagentes…) e por dia |
| Isolamento | Cópia isolada por sessão (git worktree), com comando de preparo e limpeza; aviso quando sessões em cópias diferentes mudam o mesmo arquivo, com "provável conflito" quando as linhas se cruzam |
| Verificações | Lint, typecheck e testes ao fim de cada turno, com ✓/✗ na sessão e "mandar o erro ao agente"; aba **Problemas** com cada erro numa linha (arquivo, linha, mensagem), que abre o arquivo na linha e manda ao agente só os que você marcar |
| Prompts | Prompts guardados com variáveis, enviados a uma ou várias sessões, com espera pelo fim do turno; fila de prompts por sessão, um a cada fim de turno |
| Revisão de código | Painel de mudanças com diff editável, árvore de arquivos, stage, commit e descarte com desfazer, vários repositórios na mesma pasta, realce TextMate e temas do VS Code; comentários nas linhas do diff, reunidos na aba **Revisão** e mandados ao agente num prompt só; aba **Tudo** com todos os trechos do turno numa rolagem, para marcar como visto, desfazer e comentar cada um |
| Checkpoints | Uma foto da pasta no fim de cada turno, no próprio git e fora das branches: ver só o que o último turno mudou, comparar dois turnos, voltar a um turno e desfazer |
| Buscar | `Ctrl+Shift+F`: o texto em todos os arquivos, com maiúsculas, palavra inteira, expressão regular e filtros; os resultados abrem na linha e vão ao agente |
| Abrir arquivo | `Ctrl+P`: busca aproximada pelo nome (`sesmgr` acha `SessionManager.ts`), `nome:42` abre na linha, sobre todos os arquivos da pasta da sessão |
| Terminal | Links com `Ctrl+clique` (`arquivo:linha` abre o editor do painel na linha, `http://…` abre o navegador), terminal auxiliar por sessão, layout configurável, atalhos editáveis e uso completo sem mouse |
| Interface | Português, inglês e espanhol |

**Próximos passos:** o estado de cada item do rumo atual está em [`docs/proximas-versoes.md`](docs/proximas-versoes.md).

A `v0.1.0` existe como release em rascunho, com os três instaladores, e ainda falta testá-la numa máquina limpa antes de publicar. O que falta está em [`docs/pendencias/primeira-release.md`](docs/pendencias/primeira-release.md).

## Pré-requisitos

| O quê | Para quê | Como conferir |
|---|---|---|
| [Claude Code](https://docs.claude.com/claude-code) e/ou [Codex CLI](https://developers.openai.com/codex/cli) | São os agentes que o app abre. Se faltarem, o app instala e faz o login em [Conectar conta](#contas) | `claude --version`, `codex --version` |
| [git](https://git-scm.com) 2.15 ou mais novo | Só para o painel "Ver mudanças". Se faltar, o painel oferece **Instalar o git** | `git --version` |

### O ambiente das sessões

Os agentes, o terminal auxiliar, as verificações e o git rodam com as mesmas variáveis do terminal que você abriria agora, inclusive o `PATH` do nvm, sdkman, bun, go, pyenv e o que mais o seu perfil configura:

- **Linux, aberto pelo menu:** ao abrir, o app pergunta uma vez ao seu shell (`$SHELL -i`, que lê o `.bashrc` ou o `.zshrc`) quais são as variáveis. Aberto pelo terminal, ele já tem as desse terminal e não pergunta.
- **Windows:** ao abrir, o app lê o `PATH` atual do Windows e pergunta ao PowerShell, com o seu perfil, quais são as variáveis.

Se o perfil demorar mais de 10 segundos ou falhar, o app abre com o ambiente que já tinha. O ambiente é lido de novo quando a janela de nova sessão procura os agentes e um deles não foi encontrado (no máximo a cada 30 segundos): um agente instalado com o app aberto aparece sem reiniciar. Uma variável que você mudou no perfil depois disso só vale ao reabrir o app. O que muda por pasta (direnv, mise, `.nvmrc` trocado ao entrar na pasta) fica de fora; para isso, use um [comando do agente](#comando-do-agente).

Versões de agente testadas: **Claude Code 2.1.296** e **Codex CLI 0.158.0**, as duas no Windows 10. Com uma versão mais nova o app funciona e avisa que ela ainda não foi testada; com uma mais antiga que a mínima (Claude Code 2.1.0, Codex 0.158.0), avisa que os avisos podem falhar.

## Instalação

Os instaladores para distribuição temporária são gerados manualmente pelo workflow
`Distribuição temporária`, a partir de uma tag. Ele publica somente os três
instaladores em uma página GitHub Pages pública; após o download, execute o mesmo
workflow com a ação `despublicar` para removê-la. Veja a
[ADR 0011](adr/0011-distribuicao-temporaria-de-builds.md).

**Windows.** Rode `Aurelium-<versão>-setup.exe`. O instalador não é assinado: o Windows mostra o aviso "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**.

**Linux.** Escolha um dos dois:

```bash
# .deb (Debian, Ubuntu)
sudo apt install ./Aurelium-<versão>.deb

# AppImage (qualquer distribuição)
chmod +x Aurelium-<versão>.AppImage
./Aurelium-<versão>.AppImage
```

No Linux, o Aurelium funciona como um aplicativo instalado, não como um comando de terminal:

- **Pelo menu.** Ele aparece nos aplicativos do sistema como **Aurelium**, com o ícone. O `.deb` cria a entrada ao instalar. O AppImage se coloca no menu na primeira vez que é aberto (em `~/.local/share/applications`); se você mover o arquivo, a entrada passa a apontar para o lugar novo quando ele for aberto de lá, e se apagar, ela some do menu.
- **Pelo terminal.** `aurelium` (ou `./Aurelium-<versão>.AppImage`) abre o app e devolve o terminal na hora. O app não depende mais daquele terminal: fechá-lo não fecha o Aurelium nem as sessões. Para ver o que o app escreve no terminal ao investigar um problema, abra com `aurelium --foreground`.
- **Na dock.** A janela aberta fica no mesmo ícone do atalho do menu.

Não há atualização automática no v1: para atualizar, instale a versão nova por cima.

## Como usar

### Criar uma sessão

1. Clique em **+ Nova sessão** (ou `Ctrl+Shift+N`).
2. Escolha a **pasta** onde o agente vai trabalhar e dê um **nome** à sessão. O campo já vem com a pasta da última sessão, e as **recentes** ficam logo abaixo, a um clique. Em **Preferências → Agentes → Sessões** dá para fixar uma pasta inicial.

   A **☆** ao lado do campo guarda a pasta nos **favoritos**; elas aparecem primeiro, acima das recentes, toda vez que você cria uma sessão ou troca a pasta de uma. A lista também é editada em **Preferências → Agentes → Sessões**.
3. Escolha o **agente**: Claude Code ou Codex. Quem tem mais de uma conta escolhe direto a [conta](#contas). Um agente que não está instalado aparece desabilitado, com a instrução de instalação.
4. Em **Mais opções** ficam o que nem sempre se usa: o **comando** que a sessão roda no lugar do agente (veja "Comando do agente", abaixo), a cópia isolada e o grupo.
5. **Criar e iniciar** abre o agente no terminal da sessão.

Daí em diante é o agente de sempre: digite o prompt no terminal.

Outros caminhos para o mesmo lugar:

- **Arrastar uma pasta** do gerenciador de arquivos para a janela abre **Nova sessão** já com ela preenchida. Um arquivo solto vale pela pasta em que está.
- **Renomear:** clique duas vezes no nome da sessão, ou clique com o botão direito nela e escolha **Renomear** (ou `F2` com a sessão focada). `Enter` salva e `Esc` desiste.
- **Duplicar** (o botão **⧉** na sessão, ou a paleta de comandos) abre outra sessão na mesma pasta, com o mesmo agente.
- **Trocar a pasta** de uma sessão que já existe: clique no caminho no topo da sessão, ou use a paleta de comandos. O agente trabalha na pasta em que foi aberto; se estiver rodando, o app avisa, encerra e abre de novo na nova pasta, numa conversa nova.
- **Parar e iniciar o agente** não tem botão: abrir uma sessão parada inicia o agente dela, e um agente que saiu com a sessão aberta inicia de novo com **Enter** no terminal. Para parar sem fechar a sessão, use "parar o agente" na paleta de comandos, ou peça ao próprio agente que saia (`/exit`).

### A janela

- **À esquerda**, **+ Nova sessão**, a lista das sessões, o uso das suas contas e as **Preferências**.
- **⋯ ao lado de + Nova sessão** abre o que é do app todo, pelo nome: todas as sessões numa grade, pull requests, gastos de tokens, quadro de tarefas, comandos em segundo plano e novo grupo.
- **No topo da sessão**, a conta dela e **Mudanças**. O **⋯** ao lado tem os arquivos, o terminal auxiliar, a linha do tempo, a fila de prompts, o revisor e as verificações; os três últimos ganham um botão próprio enquanto têm algo a mostrar.
- Tudo isso também está na paleta de comandos (`Ctrl+Shift+P`).

### Contas

Uma conta é uma pasta com o login do agente. O app acha as que já existem no computador (`~/.claude`, `~/.claude-trabalho`, `~/.codex`…) e mostra, embaixo da lista de sessões, **quanto de cada uma já foi usado** no limite de 5 horas e no da semana. Passando o mouse, quando cada limite volta. O número chega com a primeira resposta do agente em cada conta.

- **Abrir uma sessão numa conta:** clique nela, ou escolha em **+ Nova sessão**.
- **Trocar a conta de uma sessão:** clique no nome da conta no topo dela. O agente reinicia na outra conta **com a mesma conversa**. Durante um turno, espere ele acabar.
- **Quando a conta esgota,** uma faixa no topo da sessão diz quando ela volta e oferece **Continuar na conta…**, a que tem mais folga; o agente recebe um "Continue de onde parou". Em **Preferências → Contas** dá para deixar o app trocar sozinho, só para as contas que você marcar.
- **Conectar uma conta:** clique em **Conectar conta**, embaixo da lista, e escolha Claude ou Codex. O navegador abre, você autoriza, e a conta aparece. Se a página mostrar um código, cole-o no app. Num **computador novo** é só isso: se o agente não estiver instalado, o app mostra o comando do instalador oficial e oferece **Instalar e conectar**.
- **Uma segunda conta do mesmo provedor** pede um nome. Na página, saia da primeira conta ou abra o link numa janela anônima.
- **Ver o uso:** embaixo da lista de sessões, cada conta é o ícone do provedor com dois anéis: o de fora é o limite de 5 horas, e o de dentro, o da semana. Passe o mouse para ver os números e quando cada limite volta; clique para abrir uma sessão naquela conta.
- **Mudar o nome, remover da lista ou dar um comando próprio a uma conta:** **Preferências → Contas**. Remover só tira a conta das listas: a pasta, o login e as conversas ficam, e ela pode voltar.

O app nunca lê o seu login. A troca é entre contas do mesmo agente, e vale conferir se os termos do provedor permitem usar mais de uma. O porquê está nas ADRs [0037](adr/0037-contas-por-provedor.md) e [0041](adr/0041-conectar-conta-pelo-app.md).

### Usar pelo celular

Ver as sessões, responder, permitir um pedido, ver o que mudou e abrir uma sessão nova, no navegador do celular. Não há aplicativo para instalar nem conta nossa: o celular fala direto com o seu computador.

1. Em **Preferências → Celular**, ligue **Permitir ver e responder as sessões pelo celular**.
2. Escolha a **rede**:
   - **Tailscale** (recomendada): funciona fora de casa, e a conexão é cifrada. Clique em **Instalar e conectar**: o app instala o [Tailscale](https://tailscale.com) neste computador e abre a página para você entrar. No celular, aponte a câmera para o código, instale o app Tailscale e entre com a mesma conta. Essa parte o computador não consegue fazer por você.
   - **Rede local:** só no mesmo Wi-Fi, e **sem cifra**. Use apenas numa rede em que você confia.
   - **Só este computador:** para quem põe um túnel https na frente, como `tailscale serve --bg 4517`. Informe o endereço dele no campo.
3. Clique em **Conectar um celular** e aponte a câmera para o código. Ele vale 5 minutos e uma vez só.

Na página, cada sessão tem **Conversa**, **Mudanças** e **Terminal** (a tela como ela está, com as teclas dos menus). Escrever para uma sessão parada inicia o agente, com a conversa de antes. **+ Nova sessão** oferece as pastas que o computador já usa. O uso de cada conta aparece embaixo, e quando uma esgota dá para continuar na outra dali mesmo.

- **Quem tem um celular conectado controla os seus agentes**, e portanto pode rodar comandos no computador. Conecte só os seus; perdeu um, clique em **Desconectar** em Preferências → Celular.
- **Com a janela fechada**, as sessões continuam: o app fica ao lado do relógio (a opção **Continuar as sessões quando eu fechar a janela** liga junto com o acesso). Elas não sobrevivem a desligar o computador nem a uma atualização do app. Para encerrar tudo, use o menu do ícone ou **Encerrar o Aurelium agora**.
- **Não abriu no celular?** Na primeira vez o Windows pode perguntar se o Aurelium pode usar a rede: permita em redes **privadas**. No Linux, libere a porta 4517 no firewall, se houver um.
- **O computador precisa estar ligado.** Na tomada, com o acesso ligado, o app evita que ele suspenda sozinho.

As decisões estão nas ADRs [0038](adr/0038-sessoes-com-a-janela-fechada.md), [0039](adr/0039-sessoes-no-celular.md) e [0042](adr/0042-instalar-dependencias-pelo-app.md).

### Pedir por voz

O **🎤** no topo da lista (ou `Ctrl+Shift+L`) abre um campo e, no Windows, o ditado do sistema (`Windows+H`). Diga, por exemplo:

- "manda para Loja: rode os testes"
- "abrir Loja"
- "permitir" ou "negar"
- "nova sessão em loja: arrume o menu"

Sem um nome, o texto vai à sessão aberta. **O app mostra o que entendeu antes de fazer**; `Enter` confirma. Na mesma janela dá para fazer o atalho funcionar com o app atrás de outras janelas.

No celular, o campo no fim da lista entende os mesmos pedidos. O botão de falar aparece só em página https (um túnel como o `tailscale serve`); sem ele, use o microfone do teclado. No Linux, use o ditado que você tiver instalado. O app não grava nem recebe áudio: quem escuta é o ditado do sistema ou do navegador ([ADR 0040](adr/0040-pedidos-por-voz.md)).

### Grupos de sessões

Com várias sessões no mesmo repositório, dá para juntá-las num **grupo** (por exemplo, `XXX-REPO`) e ver cada repositório como um bloco na barra lateral.

- **Criar:** **⋯ → Novo grupo de sessões**, no topo da barra lateral, ou "Novo grupo de sessões" na paleta. Também dá para clicar com o botão direito numa sessão e escolher **Novo grupo com…**; ela já entra marcada, inclusive se estiver em outro grupo. O nome já vem com a pasta da sessão aberta, e as sessões abertas nessa pasta já vêm marcadas; ajuste e clique em **Criar grupo**.
- **Pôr e tirar sessões:** arraste a sessão para o cabeçalho do grupo, ou para entre as sessões dele. Para tirá-la, arraste para a faixa **Solte aqui para tirar do grupo**, que aparece no topo da lista durante o arraste. Pela paleta, "Mover … para o grupo …" e "Tirar … do grupo …". Com o teclado, `Alt+↑` / `Alt+↓` além da borda do grupo leva a sessão para o grupo vizinho, ou para fora.
- **Nova sessão já no grupo:** o **+** no cabeçalho do grupo. Em **Nova sessão**, o campo **Grupo** também escolhe; **Duplicar** mantém a cópia no mesmo grupo.
- **Recolher:** clique no cabeçalho. Recolhido, o grupo mostra quantas sessões tem e, em laranja, quantas estão aguardando você; nenhuma sessão do grupo fica visível na lista. O terminal da sessão aberta continua disponível até você trocar de sessão ou abrir o grupo.
- **Renomear:** clique duas vezes no nome do grupo (ou `F2` com o cabeçalho focado). **✎** edita o nome e as sessões de uma vez.
- **Desfazer:** o **×** no cabeçalho desfaz o grupo. **As sessões continuam abertas**, só deixam de estar agrupadas.

As sessões sem grupo ficam no topo da lista, e os grupos vêm em seguida, na ordem que você escolher (arraste um cabeçalho sobre o outro, ou `Alt+↑` / `Alt+↓` com ele focado). `Ctrl+1` … `Ctrl+9` seguem a lista como ela aparece. Os grupos são guardados com as sessões e voltam ao reabrir o app, recolhidos ou não; não vão no arquivo de exportação das configurações.

### Retomar a conversa

Cada sessão lembra a conversa do agente dela. Iniciar uma sessão parada (ao reabrir o app, ou o Enter depois de o agente sair) **retoma a mesma conversa**, com o aviso `[Retomando a conversa anterior.]` no terminal.

- **Claude Code:** o app escolhe o id de cada conversa nova (`--session-id`) e retoma com `--resume`. Um `/clear` ou `/resume` feito dentro do agente passa a ser a conversa da sessão.
- **Codex:** o id vem do próprio Codex depois da primeira resposta (com os hooks confiados, logo no início) e a sessão retoma com `codex resume`. Fechar o app antes da primeira resposta perde só uma conversa ainda vazia.
- **Nova conversa em “…”**, na paleta, esquece a conversa: com o agente rodando, ele reinicia numa nova.
- **Duplicar** e **trocar a pasta** começam uma conversa nova: duas sessões na mesma conversa escreveriam uma por cima da outra.
- Se a conversa não puder ser retomada (apagada, ou de outra conta, como um alias com outra pasta de configuração), o agente sai logo; o app esquece a conversa e avisa `[Não foi possível retomar a conversa. Enter inicia uma nova.]`.
- Com um comando seu no lugar do agente (um alias), a retomada só funciona se ele repassar os argumentos ao agente (`"$@"` no bash, `@args` no PowerShell).

A decisão está na [ADR 0030](adr/0030-sessao-retoma-a-conversa.md).

### Comando do agente

Quem usa o mesmo agente de mais de um jeito costuma ter aliases ou funções no perfil do shell: `claude-work` e `claude-personal`, por exemplo, uma conta em cada um. O app abre o executável do agente direto, sem shell (com as variáveis do seu shell, veja [O ambiente das sessões](#o-ambiente-das-sessões)), e por isso não enxerga aliases e funções. Para usá-los, diga qual comando a sessão roda:

- **Em uma sessão:** o campo **Comando** de **Nova sessão**. O comando fica guardado com a sessão, aparece no topo dela ao lado do nome do agente, e **Duplicar** o leva junto. Os comandos que outras sessões do mesmo agente já usam são sugeridos no campo.
- **Em todas as sessões de um agente:** **Preferências → Agentes**, um comando para o Claude Code e outro para o Codex. Vale para as sessões que não têm um comando só delas, inclusive as que já existem, a partir da próxima vez que forem iniciadas.

O comando é uma linha, como você digitaria no terminal, e pode ter argumentos (`claude-work --model opus`). Ele roda **no seu shell, iniciado como você o inicia**, e por isso aliases e funções valem: no Windows, o PowerShell com o seu perfil (`pwsh`, se estiver instalado, senão o Windows PowerShell); no Linux, o shell de `$SHELL` em modo interativo.

O que muda em uma sessão com comando:

- **O agente continua sendo o que você escolheu.** É ele que diz ao app como ler o estado da sessão; o comando não troca isso. Rodar o Codex em uma sessão de Claude Code deixa os avisos errados.
- **Os avisos dependem de o comando repassar os argumentos.** O app acrescenta ao fim do comando os argumentos que passaria ao agente. Um alias repassa sozinho; uma função precisa fazer isso (`@args` no PowerShell, `"$@"` no bash). Sem isso a sessão funciona, mas o estado passa a ser estimado ("Possivelmente aguardando").
- **O app não confere se o agente está instalado nem a versão.** Quem acha o comando é o seu shell; se ele não existir, o erro aparece no terminal da sessão.
- **Um alias de `cmd.exe` (doskey) não funciona:** no Windows o comando roda no PowerShell.

### O que cada estado significa

A bolinha ao lado do nome da sessão mostra o estado:

| Estado | Significa |
|---|---|
| **Parada** | O agente não está rodando. Sessões restauradas voltam assim e o agente inicia quando você abre a sessão; se ele sair com a sessão aberta, **Enter** no terminal inicia de novo |
| **Iniciando** | O agente foi aberto e ainda não mostrou o prompt |
| **Trabalhando** | O agente está no meio de um turno |
| **Aguardando você** | O agente está parado esperando: pediu uma permissão, fez uma pergunta ou está no prompt |
| **Terminou** | O turno acabou |
| **Erro** | O agente saiu com erro, ou não pôde ser aberto. O motivo aparece no terminal |

"Aguardando você" é o estado que pede uma ação sua, e por isso é o que mais chama atenção: a linha da sessão fica destacada em âmbar, o estado vira uma etiqueta preenchida e a bolinha pulsa algumas vezes quando a sessão passa a aguardar. O título da janela mostra quantas sessões estão aguardando, por exemplo `(3 aguardando) Aurelium`, o que aparece na barra de tarefas mesmo com o app em segundo plano.

Bolinha **cheia** quer dizer que o próprio agente informou o estado. Bolinha **vazada e tracejada**, com o texto "**Possivelmente** aguardando você", quer dizer que o app só está supondo: o agente ficou alguns segundos sem escrever nada, e isso tanto pode ser uma pergunta quanto um build demorado e silencioso. O tempo dessa suposição é ajustável nas preferências, e 0 a desliga.

### Contexto e tokens de cada sessão

Ao lado do agente, na lista, aparece quanto do contexto a conversa já ocupa (`38%`). A partir de 80% o número fica âmbar: o agente logo vai compactar a conversa e perder detalhes. Passando o mouse, o detalhe: contexto ocupado e tamanho da janela, tokens de saída, tokens novos de entrada, tokens lidos do cache, o modelo e, no Codex, quanto do limite do plano já foi usado.

- **De onde vem:** do arquivo em que o próprio agente grava a conversa (`~/.claude/projects/…` no Claude Code, `~/.codex/sessions/…` no Codex). O app lê só o que foi acrescentado, depois de cada aviso do agente e a cada 5 s enquanto ele trabalha.
- **Quando não aparece:** antes da primeira resposta, quando o app não conhece a janela de contexto do modelo, e no Codex sem os hooks confiados e antes do primeiro turno terminar.
- **Custo em dinheiro não aparece aqui:** ele fica na tela de [gastos de tokens](#gastos-de-tokens), como estimativa.
- Iniciar o agente de novo recomeça os números, mesmo quando retoma a conversa: eles voltam com o próximo aviso do agente.

### Gastos de tokens

Quanto cada sessão gastou, e em quê. Abra com `Ctrl+Shift+Y`, com **⋯ → Gastos de tokens** no topo da barra lateral ou pela paleta; a tela ocupa o lugar do terminal, como o quadro de tarefas.

- **No topo:** custo estimado, tokens (e quantos são de saída), a parte lida do cache, quantos pedidos foram feitos ao modelo e, se houver sessão do Codex, quanto do limite do plano já foi usado.
- **Por dia:** uma coluna por dia do período, com o detalhe ao passar o mouse.
- **Por sessão**, do que mais gastou ao que menos, com o grupo e os modelos de cada uma. Clicar numa sessão aberta abre a sessão.
- **Por parte do trabalho:** o que cada pedido ao modelo foi fazer, pelas ferramentas que chamou: comandos no terminal, editar, ler, buscar no código, web, subagentes, ferramentas MCP, planejar, ou só responder e pensar. Um pedido que chamou várias ferramentas é dividido entre elas. Tudo o que um subagente do Claude Code fez conta como "subagentes".
- **Por modelo** e **por tarefa** (as sessões que vieram de um cartão do [quadro de tarefas](#quadro-de-tarefas)).
- **Período:** hoje, 7 dias, 30 dias ou tudo. **Custo** ou **Tokens** escolhe o que ordena as listas e o tamanho das barras. A tela se atualiza sozinha a cada 30 s enquanto está aberta.

De onde vêm os números e o que eles querem dizer:

- **Dos arquivos de conversa dos agentes**, os mesmos do contexto acima. O app guarda só o caminho deles (`usage.json`, na pasta de dados do app) e lê cada arquivo de novo só a partir de onde parou. Uma sessão aberta antes desta versão é achada pelo id da conversa em `~/.claude/projects` (e nas pastas `~/.claude-*` de outras contas) ou em `~/.codex/sessions`.
- **Sessões fechadas continuam no relatório**, marcadas como "fechada", enquanto o arquivo do agente existir. **Esquecer as sessões fechadas** as tira do relatório sem apagar nada dos agentes.
- **O custo é estimado** pelos preços da API da Anthropic (novembro de 2026), contando à parte a escrita e a leitura do cache. Na assinatura os tokens não são cobrados um a um: o valor mostra quanto o mesmo uso custaria na API. Os modelos do Codex não têm preço no app: entram nos tokens, aparecem como "sem preço" e ficam fora do custo.

### Painel geral

Com várias sessões, a barra lateral diz *quem* precisa de você; o **painel geral** mostra *o quê*. Ele abre com `Ctrl+Shift+O`, com **⋯ → Todas as sessões numa grade** no topo da barra lateral ou pela paleta, e ocupa o lugar do terminal: todas as sessões numa grade, um bloco por grupo. Cada cartão traz:

- o nome, o agente, a bolinha de estado e há quanto tempo a sessão está nele ("Aguardando você há 4 min");
- as **últimas 6 linhas** do terminal, em texto puro: sem cores, sem linhas vazias e sem as bordas e réguas que os agentes desenham. Se não sobrar nada legível, o cartão diz isso e fica só o estado;
- a branch **⑂**, o número de arquivos mudados **±** e o resultado das verificações **✓/✗**;
- o pedido de permissão com **✓** e **✕**, como na barra lateral, a fila **⏵ n** e o aviso de conflito **⚠ n**, quando existem.

No topo, o filtro mostra **Todas**, só as que estão **Aguardando você** ou só as que estão **Trabalhando**, com quantas há em cada um. **Ordenar por atenção** (ligado de início) põe, em cada grupo, primeiro as que aguardam você, depois as com verificações falhando, depois o resto.

Um clique no cartão abre a sessão. Pelo teclado, o painel começa no cartão da sessão que estava à vista: as setas andam pelos cartões, `Enter` abre e `Esc` volta ao terminal. Escolher uma sessão na barra lateral também fecha o painel.

O painel não monta nenhum terminal: as linhas vêm do que o app já guarda de cada sessão, chegam no máximo uma vez por segundo e só das sessões que escreveram algo, e só enquanto o painel está aberto.

### Avisos

Quando um agente que estava trabalhando termina ou passa a aguardar você, o app mostra uma notificação do sistema com o nome da sessão. Clicar nela traz a janela para a frente e abre a sessão. A sessão que você está olhando não gera notificação; as outras ganham também um ponto azul na barra lateral.

Em **Preferências** (`Ctrl+,`) dá para desligar cada tipo de aviso e o som.

### Responder a um pedido sem abrir a sessão

Quando o agente pede permissão ("posso rodar `npm install`?"), a sessão ganha, na barra lateral, uma segunda linha com a ferramenta e o alvo (`Bash npm install`, `Edit src/app.ts`; um comando longo mostra o começo e o fim) e os botões **✓** (permitir) e **✕** (negar). Onde o menu do agente oferece "não perguntar de novo", aparece também **sempre**. O clique escreve no terminal do agente a tecla do menu dele, como se você tivesse digitado, e a sessão em que você está continua aberta. Na sessão que você está olhando, `Alt+Y` permite e `Alt+N` nega (editáveis em **Preferências → Atalhos**; sem pedido aberto, as teclas vão para o terminal).

- Os botões só aparecem quando o menu do agente está na tela. Se o pedido mudou entre você ver e clicar (o agente já seguiu, ou perguntou outra coisa), nada é escrito, e a sessão diz "O pedido mudou; abra a sessão".
- Uma pergunta aberta do agente ("qual das duas abordagens?") não tem botões: só pedidos de permissão, que têm resposta fixa.
- A notificação do pedido traz **Permitir** e **Negar** no Windows. No Linux ela vem sem botões, e o clique abre a sessão, como as outras.
- O pedido nunca é respondido sozinho: cada resposta sai de um clique ou de uma tecla sua.
- No Codex, o pedido só chega ao app com os hooks confiados (veja [abaixo](#codex-o-passo-de-confiança-dos-hooks)); sem eles, responda no terminal.
- Para sempre ler o terminal antes de responder, desligue **Preferências → Geral → Responder pedidos de permissão pela lista de sessões e pela notificação**: a linha com o pedido continua, sem os botões.

#### Avisar no celular

Os mesmos avisos (aguardando você, terminou, pedido de permissão e vigia do PR) podem chegar também ao celular. Escolha em **Preferências → Celular → Avisar no celular**:

- **ntfy:** instale o app ntfy no celular. No Aurelium, clique em **Gerar outro** para ter um tópico difícil de adivinhar e assine o mesmo tópico no celular. O servidor de fábrica é o público, `https://ntfy.sh`; troque pelo seu, se tiver um.
- **Telegram:** crie um bot com o @BotFather, cole o token e clique em **Guardar** (ele fica no cofre do sistema e não aparece mais), e escreva o número do seu chat com o bot.
- **Mandar um teste** confirma que chegou ou diz o que deu errado.
- De fábrica, o aviso só vai quando a janela do app não está em foco. Vai apenas o título e a frase do aviso, nunca o que o terminal mostra ([ADR 0033](adr/0033-aviso-no-celular.md)).

### Cópia isolada (git worktree)

Dois agentes na mesma pasta pisam um no outro. Para cada um trabalhar sem atrapalhar o outro, crie a sessão como **cópia isolada**: o app faz um `git worktree` do repositório, numa branch nova, e abre o agente lá. O repositório e o histórico são os mesmos; a pasta e a branch são só daquela sessão.

1. Em **Nova sessão**, escolha uma pasta que esteja num repositório git. Aparece a caixa **Cópia isolada (git worktree)**.
2. Marque. A **branch nova** vem sugerida a partir do nome da sessão (`ac/corrigir-login`), e **A partir de** é a branch atual; dá para trocar os dois.
3. **Criar e iniciar.** A cópia vai para `~/.agent-controller/worktrees/<repositório>/<branch>`.

Depois disso:

- O topo da sessão mostra a branch, com o ícone **⑂**.
- **O `.env` vai junto:** o git não leva para a cópia o que ele ignora, e o projeto sem o `.env` não sobe. Por isso o app copia, do repositório para cada cópia nova, os arquivos de **Preferências → Sessões → Arquivos copiados para cada cópia nova** (`.env` e `.env.*` de fábrica; um padrão por linha, `*` vale qualquer trecho do nome). Só o que falta na cópia é copiado, antes do comando de preparo; nada nela é sobrescrito.
- **Portas:** o que a sessão abre (um `npm run dev`) aparece no topo como `:3000`, e o clique abre a página na **prévia**, dentro do app (veja [Prévia da página](#prévia-da-página)). Assim fica claro qual cópia está em qual porta. O app lê as portas a cada 15 s, junto com o CPU e a memória (`netstat` no Windows, `ss` no Linux).
- O painel de mudanças mostra só o que aconteceu na cópia. Em **Comparar com**, a opção **A base da branch** mostra tudo o que a branch mudou desde que saiu da base: os commits dela e o que ainda não tem commit.
- **Duplicar** uma sessão em cópia abre a nova na mesma cópia. Enquanto as duas existirem, uma faixa avisa que elas mexem nos mesmos arquivos.
- **Ao fechar**, o app pergunta o que fazer com a cópia. **Manter** (o padrão) deixa a pasta e a branch; dá para abrir outra sessão nela depois. **Remover a cópia** apaga a pasta, e só é possível quando nada nela está sem commit e nenhuma outra sessão a usa; com mudanças, o app diz quais e não remove. A **branch nunca é apagada**.
- **Da cópia ao PR:** o botão **PR** no topo da sessão (ou "Abrir o PR da cópia" na paleta) mostra a branch, a base e os commits que a base não tem.
  - **Fazer push e abrir o PR:** faz push da branch da cópia para o remote dela (sem `--force`, e nunca para a base) e abre o PR no GitHub ou no GitLab do remote, com o título e a descrição que você vê e edita. A descrição começa com os commits e, se o cartão do quadro veio de uma issue, `Closes #12`. **Abrir como rascunho** abre o PR como draft. O repositório entra na lista do painel de pull requests, para o PR aparecer lá. Mudanças sem commit ficam de fora do push, e o diálogo avisa quantas.
  - **Atualizar com a base:** traz para a cópia o que entrou na base depois que ela foi criada, por um merge (a branch não é reescrita). Busca a base no remote antes, se ele a tiver. Se der conflito, o merge fica parado na cópia, o diálogo lista os arquivos e **Mandar o conflito ao agente** abre o prompt com eles. Com mudanças sem commit na cópia, a atualização é recusada.
  - **Cópias empilhadas:** uma cópia nova pode partir da branch de outra (em **A partir de**, a branch de uma cópia aparece como `ac/modelo · cópia de “Modelo”`). Ela continua o trabalho de baixo: o PR dela vai para a branch de baixo, o diálogo **PR** diz que está empilhada e quantos commits a de baixo tem que ela ainda não tem, e **Trazer … para a cópia** pega o que mudou lá.
  - O push e a busca usam o login do git da sua máquina (credential manager, chave ssh), sem terminal: se faltar credencial, o erro do git aparece no diálogo. A decisão está na [ADR 0029](adr/0029-push-e-pr-da-copia-isolada.md).

**Conflito entre sessões.** As cópias evitam que dois agentes escrevam no mesmo arquivo ao mesmo tempo, mas não o conflito na hora de juntar as branches. Por isso o app cruza o que cada sessão mudou em todas as cópias do mesmo repositório (e na pasta original dele) e avisa quando duas mexem no mesmo arquivo:

- Na barra lateral, a sessão ganha um **⚠ n**: n arquivos dela também mudaram em outra sessão. Passe o mouse para ver em qual ("2 arquivos também mudados em “refatorar-ipc”"). Fica vermelho quando há **provável conflito**: as linhas mudadas nas duas se cruzam ou encostam, que é quando o merge do git para. Sem isso, é só "mesmo arquivo".
- No painel de mudanças, o arquivo em comum tem a mesma marca. Passar o mouse diz com qual sessão; **um clique abre o mesmo arquivo nela**, com o painel em **A base da branch** quando o arquivo já tem commit lá.
- Conta o que ainda não tem commit e os commits da branch desde a base, os mesmos de **A base da branch**. Sessões na mesma cópia não se avisam entre si: elas dividem os próprios arquivos.
- O app olha de novo quando o painel de uma das sessões vê uma mudança e no fim de cada turno, no máximo uma vez a cada 5 segundos por repositório. Ele não abre observador de pasta novo para isso: uma sessão sem o painel aberto é revista no fim do turno.

Em **Preferências → Sessões → Conflito entre sessões** dá para desligar o aviso, deixar de contar as sessões paradas e editar a lista de arquivos que ele ignora: um padrão por linha, já com os lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock` e outros).

Em **Preferências → Sessões** você escolhe a **pasta das cópias** e um **comando para preparar cada cópia nova** (por exemplo, `npm ci`), que roda uma vez, na cópia, antes de a sessão abrir; se ele falhar, a sessão não abre, e a cópia fica. A mesma aba lista as cópias, com branch, tamanho, data e quais sessões as usam, e remove as que nenhuma sessão usa. Esses dois ajustes ficam com as sessões, não vão no arquivo de exportação das preferências.

Os agentes perguntam se confiam em cada pasta nova, e cada cópia é uma pasta nova. No Windows, um `node_modules` fundo dentro da cópia pode passar do limite de caminho; se acontecer, `git config --global core.longpaths true` ajuda o git, e uma pasta de cópias curta ajuda o resto.

### Quadro de tarefas

Cartões que viram sessões. Abra com `Ctrl+Shift+B`, com **⋯ → Quadro de tarefas** no topo da barra lateral ou pela paleta ("Novo cartão no quadro de tarefas"); ele ocupa o lugar do terminal, como o painel geral. Há um quadro por repositório git, escolhido no topo (ele abre no da sessão à vista; **Outra pasta…** escolhe outro).

- **Novo cartão:** título, descrição (vira o primeiro pedido; vazia, vale o título), agente, grupo e, se quiser, cópia isolada na branch `ac/<título>`. Cole uma lista de linhas no título e sai um cartão por linha (até 50).
- **Cartões das issues:** no mesmo diálogo, **Importar issues…** lista as issues abertas do repositório (até 50, as atualizadas por último primeiro), lido no GitHub ou no GitLab pelo remote da pasta (`https` ou `ssh`), com o login do `gh` ou do `glab`, como o painel de pull requests. Filtre, marque quantas quiser e cada uma vira um cartão: o título leva o número (`#12 Login quebra`), a descrição traz o texto e o link da issue (é o que o agente recebe), e a branch da cópia leva o número também (`ac/12-login-quebra`).
- **Iniciar** (no cartão, ou marque até 4 e use **Iniciar n selecionados**): cria a cópia, a sessão e manda a descrição quando o agente fica pronto. O quadro continua aberto.
- **Colunas:** **A fazer** (sem sessão), **Em andamento** (trabalhando, ou com itens na fila), **Precisa de você** (aguardando, parado ou com as verificações falhas), **Revisar** (o turno terminou) e **Feito**. O cartão com sessão mostra o mesmo resumo do painel geral e abre a sessão ao clicar.
- **Arrastar** só entre A fazer e Feito, e para reordenar; as outras colunas seguem o estado. **Feito** pergunta o que fazer com a sessão e a cópia, como ao fechar uma sessão. O cartão também fica feito quando a branch dele recebe commits e entra na base (conferido ao abrir o quadro e no fim do turno).
- Se você fecha a sessão à mão, o cartão volta para **A fazer** com a marca "sessão fechada" e a branch, que continua no repositório.

A decisão está na [ADR 0025](adr/0025-tarefas-como-origem-das-sessoes.md).

### Pull requests e pipelines

Os PRs do GitHub e os MRs do GitLab (gitlab.com ou o da empresa) dos repositórios que você escolhe, com o pipeline de cada um. Abra com `Ctrl+Shift+U` ou com **⋯ → Pull requests** no topo da barra lateral; ele ocupa o lugar do terminal, como o quadro de tarefas.

- **Login:** o do CLI de cada serviço; o app não guarda token.
  - **GitHub:** instale o [`gh`](https://cli.github.com) e rode `gh auth login` uma vez. Com mais de uma conta no `gh`, o quadro do GitHub mostra a lista **Conta do gh** para escolher a que enxerga os repositórios (a conta ativa do `gh` não muda).
  - **GitLab:** instale o [`glab`](https://gitlab.com/gitlab-org/cli) e rode `glab auth login` (para o GitLab da empresa, `glab auth login --hostname gitlab.empresa.com`).
- **Repositórios:** um quadro para o GitHub e outro para o GitLab, cada um com uma caixa: clique para ver os repositórios que a conta enxerga, digite para filtrar e marque quantos quiser. A mesma caixa aceita nomes (`dono/repo`) e endereços colados, separados por vírgula. Do GitLab, o endereço do projeto, de um MR dele ou de clone; o app guarda `servidor/grupo/projeto`. **Copiar a lista** leva os nomes para outra máquina. No máximo 40.
- **Abas:** **Meus**, **Para eu revisar** e **Todos abertos**. Os MRs do GitLab têm o número com `!`. Cada PR mostra o pipeline (verde, vermelho ou âmbar), quantos jobs passaram, autor, branch, revisão, revisores e comentários. Clique no título para abrir no navegador.
- **Pipeline quebrado:** os jobs que falharam aparecem com link, e **Mandar ao agente corrigir** abre o prompt "Corrigir pipeline" com o fim do log de cada job, já apontado para a sessão que está na branch do PR. O texto do prompt se edita em **Preferências → Prompts** (variáveis `{pr}` e `{pipeline}`).
- **Revisar aqui:** o botão **Revisar** de cada PR abre, no lugar da lista, as mudanças dele (arquivo por arquivo, com o antes e o depois de cada trecho) e os comentários que já estão nas linhas. Sem ir ao site:
  - **Comentar uma linha:** o **+** que aparece ao passar o mouse na linha abre uma caixa; **Adicionar à revisão** guarda o comentário como rascunho, na tela.
  - **Publicar:** **Comentar**, **Aprovar** ou **Pedir mudanças** mandam os rascunhos e o comentário geral de uma vez, como uma revisão só, contra o commit que você leu. Se o PR andou nesse meio-tempo, o serviço recusa e a tela diz por quê. No próprio PR, aprovar e pedir mudanças ficam desligados (o serviço não deixa). O GitLab não tem "pedir mudanças": os comentários vão sem aprovação.
  - **Merge:** **Fazer merge**, depois de perguntar, do jeito escolhido ao lado: **squash** (um commit só, o padrão), **commit de merge** ou, no GitHub, **rebase** (os commits por cima da base; o merge do GitLab não tem essa opção). Apaga a branch se **Apagar a branch depois** estiver marcado. Só fica ligado quando o serviço diz que o PR pode entrar; senão, a etiqueta diz o motivo (conflito, rascunho, revisão ou pipeline pendente).
  - **Recarregar** lê de novo; **Abrir no GitHub** (ou GitLab) continua lá para o que a tela não mostra. `Esc` volta à lista.
- **Vigiar:** nos PRs seus, o botão **Vigiar** faz o conserto ir sozinho. Quando o pipeline daquele PR falha, o prompt "Corrigir pipeline", com o fim dos logs, entra na fila da sessão que está na branch do PR e sai no fim do turno; um aviso conta para qual sessão foi. Uma falha nova toma o lugar da anterior que ainda estava na fila. Depois de 3 falhas seguidas o vigia para e avisa; um pipeline verde zera a contagem. Sem sessão na branch, o aviso diz isso e a tentativa não conta. A etiqueta ao lado do botão mostra o estado ("vigiando o pipeline", "mandado ao agente (1 de 3)", "parou depois de 3 tentativas"). Ligar o vigia num PR já quebrado manda o conserto na hora. Quando outra pessoa comenta num PR vigiado, as conversas ainda abertas (onde, quem e o quê; as resolvidas e as só suas ficam de fora) vão do mesmo jeito para a fila, com o prompt "Responder à revisão do PR" (variáveis `{pr}` e `{revisao}`). Comentários não gastam tentativas, e os mesmos comentários não vão duas vezes. A escolha fica nas preferências.
- **Avisos:** pipeline de um PR seu falhou, comentário novo num PR seu e pedido de revisão para você. Cada um se liga ou desliga no painel, em **Repositórios**. O botão **⋯** mostra quantos PRs seus estão com o pipeline quebrado.

O app consulta a cada minuto (mais espaçado acima de 15 repositórios). Só escreve no serviço quando você clica para publicar uma revisão ou fazer merge ([ADR 0028](adr/0028-escrever-nos-servicos-de-repositorio.md)). Sem repositório na lista, não consulta nada. Se um serviço não responde, o outro continua aparecendo. O Bitbucket não entra. A decisão está na [ADR 0027](adr/0027-servicos-de-repositorio.md); os detalhes, em [`docs/v2/acompanhar-prs`](docs/v2/acompanhar-prs/README.md).

### Comandos em segundo plano

Para o que fica rodando o dia todo e não é de nenhuma sessão: o proxy do banco (um alias como `sql_exp_prod`), um túnel, um servidor local. Abra com `Ctrl+Shift+K` ou com **⋯ → Comandos em segundo plano** no topo da barra lateral.

- **+ Novo comando:** nome, a linha de comando e, se quiser, a pasta. Ele roda no **seu shell**, com os aliases e as funções do seu perfil: `bash -ic` (ou o `$SHELL`) no Linux, PowerShell com o perfil no Windows.
- **Ligado:** marcado, roda agora e volta a rodar quando o app abrir; desmarcado, para. Todos param quando o app fecha.
- **Estado:** rodando (há quanto tempo), desligado, parou sozinho (com o código) ou não iniciou. Quando um cai sozinho, chega um aviso e o botão **⋯** mostra quantos caíram; **Reiniciar** sobe de novo.
- **Saída:** a de cada comando, num terminal. O que se digita ali vai para ele.

Os detalhes estão em [`docs/v2/comandos-em-segundo-plano`](docs/v2/comandos-em-segundo-plano/README.md).

### Revisor automático

Outra sessão, com o contexto limpo, lê o que cada turno mudou e escreve observações; você escolhe quais devolver ao agente. Clique em **⋯ → Revisor** no topo da sessão (a pasta precisa estar em um repositório git, e os [checkpoints](#linha-do-tempo-e-checkpoints) ligados) e escolha quem revisa: uma **sessão nova** (o app a cria na mesma pasta e no mesmo grupo, no modo só leitura do agente) ou uma que já existe, de qualquer agente. O revisor leva um 🔍 na lista.

- **Quando:** a cada turno que mudou arquivos e passou nas verificações do fim do turno (de fábrica), ou só quando você clicar em **Revisar agora**. Cada revisão é um turno a mais de um agente: com o gatilho a cada turno, o custo dobra.
- **O que o revisor recebe:** o prompt guardado "Revisar o turno" (Preferências → Prompts), com o caminho de um arquivo com o diff do turno; o diff não vai colado no terminal. Um diff acima de 200 KB vira a lista de arquivos e o comando do git para lê-los.
- **O que volta:** o revisor escreve as observações em `~/.agent-controller/handoffs/<id>/revisao.md`, fora do repositório, uma por linha (`- arquivo:linha — texto`). Quando o arquivo aparece, a sessão mostra **Revisão pronta (n)** no cabeçalho e 🔍 n na lista. Sem resposta em 15 minutos, o app desiste e avisa; leia então o terminal do revisor. Um agente em modo só leitura pede permissão para escrever esse arquivo: libere uma vez.
- **Devolver:** abra **Revisão pronta**, marque as observações que valem e clique em **Devolver ao agente**: o diálogo de envio abre com elas escritas, para você ler, editar e enviar. O app nunca manda a revisão ao agente por conta própria.

A decisão está na [ADR 0023](adr/0023-passagem-de-trabalho-por-arquivo.md).

### Fluxos entre sessões

Regras num **grupo** que passam o trabalho de uma sessão à outra: "quando **A** fizer **X**, mandar **isto** para **B**". Clique em **⇢** no cabeçalho do grupo (passe o mouse sobre ele) para abrir o **Fluxo**.

- **Regra:** De (uma sessão do grupo) · Quando (terminar o turno, as verificações passarem, as verificações falharem ou a sessão escrever o arquivo de volta) · Para (outra sessão do grupo) · o texto a mandar · **Confirmar antes de mandar** · **Limite de voltas** (1 a 10; vale para regras que fecham um ciclo, como implementar → revisar → implementar).
- **Variáveis do texto:** as dos prompts guardados e mais `{diff_do_turno}` (arquivo com o diff do último turno da sessão de origem), `{saida}` (o arquivo de volta da origem), `{saida_destino}` (onde o destino deve escrever a resposta) e `{sessao_origem}`. O diálogo mostra o arquivo de volta de cada sessão (`~/.agent-controller/handoffs/<id>/revisao.md`): peça ao agente que escreva ali.
- **Modelos prontos:** "Autor e revisor" e "Plano → implementação → revisão" preenchem as regras na lista; ajuste e clique em **Salvar regras**.
- **Aprovação:** de fábrica a regra só **prepara** o envio. Na barra lateral, a sessão de origem mostra `→ destino ✓`: um clique manda. Também dá para aprovar ou descartar no diálogo. O texto entra na [fila de prompts](#fila-de-prompts) do destino, que só o entrega com o agente livre.
- **Freios:** ao chegar no limite de voltas o fluxo para e o histórico diz qual regra parou; ele também para sozinho quando uma sessão do fluxo pede permissão ou faz uma pergunta. **⏸** / **▶** no cabeçalho do grupo para e retoma. Um fim de turno só estimado (sem sinal confirmado do agente) não dispara regra.
- **Histórico:** o diálogo lista o que cada regra preparou, mandou ou descartou. Envios preparados e histórico não sobrevivem a fechar o app; as regras sim, guardadas com o grupo (fora da exportação das configurações).

A decisão está na [ADR 0024](adr/0024-regras-que-enviam-sozinhas.md).

### Ver o que o agente alterou

**Ver mudanças** (botão **Mudanças** no topo da sessão, `Ctrl+Shift+G`, ou "ver mudanças" na paleta de comandos) abre o painel de mudanças:

- A lista dos arquivos adicionados, modificados, removidos, renomeados e não rastreados, agrupados por pasta.
- O antes e depois do arquivo selecionado, lado a lado ou em linha.
- **Edição:** o lado direito é o arquivo como está na pasta. Dá para digitar nele e salvar com `Ctrl+S` ou o botão **Salvar**; a seta entre os dois lados desfaz um trecho. Se o agente escrever no mesmo arquivo enquanto você edita, o app não grava por cima: avisa e deixa você escolher entre recarregar e sobrescrever.
- **Cores do código:** o código é colorido como no VS Code, com as mesmas gramáticas (funções, parâmetros, propriedades e tipos com cores próprias) e a linguagem tirada do nome do arquivo, inclusive `Dockerfile`, `Makefile`, `.env`, JSON, TOML, Vue e Svelte. O seletor ao lado do nome do arquivo mostra a linguagem detectada e deixa escolher outra só para aquele arquivo. Arquivos com mais de 30 000 linhas ficam com o realce mais simples do Monaco.
- **Comparar com**: o último commit, o início da sessão (só o que mudou desde que o agente foi aberto) ou, num repositório git, **O turno anterior** (só o que o último turno mudou; veja [Linha do tempo e checkpoints](#linha-do-tempo-e-checkpoints)).
- **Git, comparando com o último commit:**
  - **Marcar para o commit:** a caixa ao lado de cada arquivo faz o *stage* dele; desmarcar desfaz, sem mexer no arquivo. A lista se divide em **Para o commit** e **Fora do commit**. Uma caixa pela metade quer dizer que só parte das mudanças do arquivo está marcada.
  - **Commit:** com algo marcado, o rodapé mostra o que entra e pede a mensagem; **Commit** (ou `Ctrl+Enter`) faz o commit do que está marcado. Os hooks do repositório rodam; se um falhar, o que ele disse aparece no painel e nada é feito. O app não faz push nem `--amend`.
  - **Descartar:** o botão **↺** de um arquivo (aparece ao passar o mouse) devolve o arquivo ao que o último commit tem, ou o apaga se for novo. O app pergunta antes, guarda uma cópia em `~/.agent-controller/descartados/` e mostra **Desfazer** logo em seguida. As cópias ficam 30 dias. Desfazer não funciona se o arquivo mudou depois de descartado, para não apagar o que foi escrito nele.
  - Com o agente trabalhando, descartar e fazer commit pedem uma confirmação a mais. Se o agente estiver usando o git ao mesmo tempo, o app avisa que o repositório está ocupado; é só tentar de novo.
- A lista se atualiza sozinha enquanto o painel está aberto.
- **Links no terminal:** `Ctrl+clique` num caminho impresso no terminal do agente, no terminal auxiliar ou na saída das verificações abre o arquivo no editor do painel (em **Todos os arquivos**), já na linha. Valem `src/x.ts:12`, `src/x.ts:12:3`, `src/x.ts(12,3)` (tsc), `File "x.py", line 12` (Python) e o caminho sozinho, relativo à pasta da sessão ou absoluto (no Windows também `C:\x\y.ts`, `/c/x/y.ts` e `x\y.ts`). Só vira link o que **é um arquivo dentro da pasta da sessão** (um link simbólico para fora não conta): um caminho de fora ou que não existe fica como texto. `http://…`, `https://…` e `localhost:3000` abrem no navegador. Sem o `Ctrl` nada muda (não há sublinhado, e o clique só seleciona), então copiar texto continua como sempre; por isso o clique simples numa `http://…` já não abre o navegador.
- **Abrir arquivo rápido:** `Ctrl+P` (ou "Abrir arquivo pelo nome…" na paleta) abre uma caixa no topo, no estilo da paleta de comandos, que busca pelo nome entre **todos** os arquivos da pasta da sessão. A busca é aproximada: as letras só precisam aparecer na ordem, e valem mais as que começam uma palavra (depois de `/`, `_`, `-` ou `.`), as maiúsculas de um nome em `camelCase` e as que estão no nome do arquivo e não nas pastas (`sesmgr` acha `SessionManager.ts`, `ipcts` acha `ipc.ts`, `s/c/git` acha `src/core/git/…`). As letras encontradas aparecem em destaque. `Enter` abre o arquivo no editor do painel (em **Todos os arquivos**); `nome:42` (ou `nome:42:7`) abre na linha. Com a caixa vazia ela lista os arquivos que você abriu por último naquela sessão (por ela ou por um link do terminal), marcados `recente`, e os que **mudaram**, com a letra do painel (`M`, `A`, `U`…). Os arquivos ocultos e os ignorados pelo git seguem a caixa **Ocultos** do painel (em Preferências → Geral e no atalho `Ctrl+Shift+H`); numa pasta ignorada inteira (`node_modules`) não se entra. Num repositório a lista vem de `git ls-files`; fora do git a pasta é percorrida; ambos com limite de 50 mil arquivos (a caixa avisa). A lista fica na memória só enquanto a caixa está em uso e é descartada um minuto depois. Com o foco **no terminal** o `Ctrl+P` continua sendo da tecla do shell (histórico); para usá-lo também ali, marque **Ctrl+P também vale com o foco no terminal** em Preferências → Geral. A paleta funciona de qualquer lugar.
- **Vários repositórios:** se a pasta da sessão guarda mais de um repositório (lado a lado numa pasta comum, ou um dentro do outro), a lista ganha um cabeçalho por repositório, com a branch e a contagem de cada um, e o contador do botão soma todos. Com um repositório só, nada muda.

### Todos os trechos numa rolagem

A aba **Tudo** do painel (ou "Tudo" na paleta) junta os trechos alterados de todos os arquivos, um depois do outro, com o nome do arquivo em cima e 3 linhas de contexto. Dá para ler o turno inteiro de cima a baixo, sem clicar arquivo por arquivo.

- **Visto:** marca o trecho como revisado e o recolhe; o topo conta "4 de 12 trechos vistos". **Arquivo visto** marca todos os trechos de um arquivo. Se o agente mudar um trecho de novo, ele volta a aparecer. **Mostrar os vistos** traz os recolhidos de volta. As marcas duram enquanto o app está aberto.
- **Desfazer:** devolve aquele trecho ao que era, no arquivo do disco, depois de perguntar (e de perguntar de novo se o agente estiver trabalhando). Se o arquivo mudou desde que a rolagem foi lida, o app não grava, avisa e atualiza a lista. Só vale para um arquivo que já existia e está no disco; um arquivo novo se descarta pelo **↺** da lista.
- **Comentar:** comenta as linhas alteradas do trecho, como no editor (veja [Revisar e pedir ajustes](#revisar-e-pedir-ajustes)). Os comentários aparecem logo abaixo do trecho.
- **Abrir no arquivo** leva ao editor do painel, na linha do trecho, para editar.
- Segue o **Comparar com** do painel: último commit, início da sessão, base da branch ou um checkpoint. Arquivos binários ou com mais de 20 mil linhas aparecem só com o nome. Lê até 150 arquivos.

### Buscar no projeto

`Ctrl+Shift+F` (ou a aba **Buscar** do painel, ou "Buscar no projeto" na paleta) busca um texto em todos os arquivos da pasta da sessão.

- **Opções:** **Aa** (maiúsculas), **ab** (palavra inteira), **.\*** (expressão regular), **Incluir** e **Excluir** (`src/**`, `*.test.ts`, separados por vírgula) e **Só nos arquivos mudados**. `Enter` busca.
- **Resultados** agrupados por arquivo, com a linha. O clique abre o arquivo no editor do painel, na linha.
- **Mandar ao agente:** os resultados (`arquivo:linha: trecho`, até 300) abrem no diálogo de envio, para você pedir algo sobre eles ("troque todos estes por…").
- Num repositório, a busca é a do `git grep`: respeita o `.gitignore`, pula binários e inclui os arquivos novos ainda sem commit. Fora do git, lê os arquivos da pasta (sem os ocultos e os maiores que 1 MB). Para em 2 000 resultados e em 30 s. A decisão está na [ADR 0032](adr/0032-busca-por-git-grep.md).

### Prévia da página

O que a sessão serve abre dentro do app, no lugar do terminal: clique numa porta no topo da sessão (`:3000`) ou use "Prévia" na paleta.

- **Endereço:** só páginas desta máquina (`localhost`, `127.0.0.1`); escreva o endereço ou só a porta. As portas da sessão ficam como botões na barra. Um link para fora abre no seu navegador, e **Abrir no navegador** leva a página atual para lá.
- **Marcar e mandar ao agente:** tira um print da página e abre um diálogo em que você arrasta para marcar, em vermelho, o que está errado, e escreve uma nota. O print com as marcas é gravado nos dados do app, e o prompt leva o caminho do arquivo ao agente da sessão, que lê a imagem.
- A página roda isolada do app (sem acesso a ele, com cookies próprios) e some enquanto um diálogo do app está aberto. `Esc` ou **×** fecham a prévia. A decisão está na [ADR 0031](adr/0031-previa-embutida-de-localhost.md).

### Revisar e pedir ajustes

Em vez de descrever no terminal "no arquivo X, perto da linha Y, troque Z", comente nas linhas do diff, como numa revisão de pull request, e mande tudo ao agente de uma vez.

- **Comentar:** no editor do painel (lista de mudanças ou **Todos os arquivos**), selecione as linhas (ou ponha o cursor numa) e clique em **Comentar**, no topo do editor ou no menu do botão direito. Também dá para clicar no **+** que aparece na margem, ao lado do número da linha; com várias linhas selecionadas, o **+** comenta a seleção inteira. Escreva o que mudar e salve (`Ctrl+Enter`).
- **No editor:** cada comentário aparece logo abaixo das linhas que comenta, com as linhas destacadas e uma marca na margem. Clicar no comentário (ou na marca) abre para editar ou apagar.
- **Desatualizado:** se o agente mudar as linhas depois do comentário, ele fica tracejado. O trecho de código guardado na hora vai junto ao agente, então ele acha o lugar mesmo assim.
- **Aba Revisão:** no painel, ao lado de **Problemas** (ou "Revisão" na paleta), a lista dos comentários por arquivo, com a contagem no botão. Clicar num comentário abre o arquivo na linha; o **×** apaga um; **Limpar revisão** apaga todos.
- **Enviar ao agente (N)** abre o diálogo de envio do prompt de fábrica **Aplicar a revisão**, com a variável `{revisao}`: cada comentário numerado, com `arquivo:linha`, o trecho de código e o texto. Dá para editar o texto, esperar o fim do turno ou pôr na fila, como qualquer prompt. Quem apagou esse prompt recebe o texto de fábrica do mesmo jeito.
- **Depois de enviar**, os comentários que foram saem da lista; um escrito enquanto o diálogo estava aberto fica.
- Os comentários são **por sessão** e ficam guardados ao fechar o app (em `review.json`, na pasta de dados). Fechar a sessão apaga os dela. Até 200 comentários por sessão.

### Ver todos os arquivos da pasta

**Arquivos** (em **⋯**, no topo da sessão, `Ctrl+Shift+E`, ou o botão **Todos os arquivos** dentro do painel) troca a lista de mudanças por uma árvore com tudo o que há na pasta, a partir da raiz do repositório. Funciona também em pastas sem git.

- As pastas abrem no lugar, e só são lidas quando abertas. Com o teclado: setas para andar, `→` e `←` para abrir e fechar, `Enter` para abrir o arquivo.
- O arquivo escolhido abre no mesmo editor do painel de mudanças, e pode ser editado e salvo do mesmo jeito.
- **Ocultos** (caixa no painel, `Ctrl+Shift+H`, ou em Preferências) mostra também o que normalmente fica de fora: arquivos e pastas que começam com ponto (`.env`, `.github`, a própria `.git`) e o que o `.gitignore` cobre (`node_modules`, saídas de build). Eles aparecem esmaecidos. A escolha fica guardada.
- Os arquivos que mudaram continuam marcados com a mesma letra da lista de mudanças.

### Linha do tempo e checkpoints

No fim de cada turno que mudou arquivos, o app tira uma **foto** da pasta (um *checkpoint*) e a guarda no próprio git, numa ref escondida (`refs/agent-controller/checkpoints/<sessão>/<n>`). Isso não cria commit na branch, não mexe no índice nem nos arquivos, e não aparece no `git log`. Com isso dá para deixar o agente correr: um turno ruim se desfaz em um clique.

- **Linha do tempo** (em **⋯**, no topo da sessão, ou "linha do tempo" na paleta): a lista dos checkpoints, do mais novo ao mais antigo, com a hora, quantos arquivos mudaram e o **✓**/**✗** das verificações daquele turno. **Início** é a pasta como a sessão a encontrou.
- **Ver o que mudou** num checkpoint abre o painel com o que mudou nele em relação ao anterior. **Comparar dois pontos** escolhe qualquer par (ou um ponto e a pasta agora). Entre dois checkpoints o painel é só leitura.
- **O turno anterior**, em "Comparar com" no painel, mostra só o que o último turno mudou.
- **Voltar a este turno** devolve os arquivos ao que eram naquele ponto: o que mudou volta, o que não existia é apagado (o que o `.gitignore` cobre, nunca). Antes, o app tira mais uma foto ("Antes de voltar ao turno N"), e **Desfazer** volta a ela. Pede confirmação, e mais uma se o agente estiver trabalhando. Se o agente estiver usando o git na hora, o app avisa que o repositório está ocupado.
- **A conversa do agente não volta.** Ele não sabe que os arquivos mudaram; **Avisar o agente** escreve isso no terminal dele (sem Enter, a não ser que **Enviar com Enter** esteja ligado).
- **Diferença para o `/rewind` do Claude Code:** o `/rewind` volta a conversa e os arquivos que o próprio Claude editou. O checkpoint vale para os dois agentes e para tudo o que mudou na pasta, inclusive por um comando no shell (um `sed`, um gerador de código), mas não mexe na conversa. Um não substitui o outro.
- **Quanto guardar:** em **Preferências → Sessões**, ligar ou desligar, quantos por sessão (50) e por quantos dias (7), e quanto espaço os checkpoints de cada sessão ocupam no repositório, com **Podar agora**. Um arquivo maior que 2 MB fica fora da foto (o checkpoint avisa) e voltar não mexe nele.
- **Fechar a sessão** pergunta se apaga os checkpoints dela; mantidos, saem sozinhos depois do prazo. Para apagar todos de um repositório à mão: `git for-each-ref --format='delete %(refname)' refs/agent-controller | git update-ref --stdin`.
- Fora de um repositório git, ou numa pasta comum com vários repositórios dentro, não há checkpoints nem linha do tempo.

### Verificações ao fim do turno

"Terminou" diz que o agente parou, não que o trabalho está certo. As **verificações** são os comandos que dizem isso: `npm run lint`, `npm test`, o que o projeto usar. O app os roda sozinho quando o agente termina um turno que mudou arquivos, e mostra o resultado na sessão.

1. Clique em **⋯ → Verificações** no topo da sessão (ou "Verificações de “X”" na paleta de comandos).
2. Se a pasta tem um `package.json`, os scripts `lint`, `typecheck`, `check` e `test` aparecem como sugestão, já com o gerenciador do projeto (`npm`, `pnpm`, `yarn`, `bun`). Clique para adicionar, ou escreva os seus em **+ Adicionar verificação**.
3. **Salvar.** Só os comandos salvos rodam; uma sugestão sozinha nunca roda.

Cada verificação tem um nome, o comando (uma linha, como no terminal), um limite de tempo em segundos e a caixa **Ao fim do turno**. Desmarcada, ela só roda quando você pedir.

Daí em diante:

- **Quando roda:** ao fim de cada turno do agente, se algum arquivo da pasta mudou desde a última rodada (o app compara o commit, o `git status` e a data de cada arquivo alterado). Fora de um repositório git, roda a cada turno. **Rodar agora**, no mesmo diálogo ou na paleta, roda todas na hora.
- **Onde roda:** no seu shell, na pasta da sessão, como o comando de um agente: PowerShell com o seu perfil no Windows, `$SHELL` no Linux. Sem terminal e com `CI=1`, uma depois da outra.
- **O resultado** aparece na barra lateral e no botão: **✓** tudo passou, **✗ 2** duas falharam, **…** na fila ou rodando, **–** cancelada. O diálogo mostra cada comando, quanto tempo levou e a saída (só o final, se for longa).
- **O agente voltou a trabalhar:** a rodada em andamento é cancelada, porque o resultado já estaria velho. A próxima vem no fim desse turno.
- **Aviso:** se as verificações de um turno falham numa sessão que você não está olhando, o app avisa ("Verificações falharam: 1 de 2."). Segue a preferência do aviso de "terminou".
- **Mandar o erro ao agente:** com uma rodada que falhou, o botão cola no prompt do agente o que falhou (o comando e as últimas linhas da saída), numa linha só, com **⏎** onde havia quebra de linha. Ele **não envia**: confira no terminal e aperte **Enter**. Uma linha só porque, no Windows, uma quebra de linha colada no agente pode enviar o texto antes da hora.
- No máximo duas sessões rodam verificações ao mesmo tempo; as outras esperam a vez.

#### Aba Problemas

No painel de mudanças, a aba **Problemas (7)** (ao lado de **Todos os arquivos**; ou "Problemas: ver os erros das verificações" na paleta) lista cada erro e aviso da última rodada, em vez do bloco de saída do diálogo:

- **Como o app lê:** enquanto o comando escreve, linha a linha, sem guardar a saída inteira. Entende `tsc` (comum e `--pretty`), `eslint` (formato `stylish`), `vitest` e `jest` (o primeiro arquivo do projeto na pilha de cada teste que falhou) e `cargo`; qualquer outra ferramenta que escreva `arquivo:linha:coluna: mensagem` (ruff, go vet, pytest, `eslint -f unix`, gcc) vale pelo leitor genérico, que só aceita caminhos de arquivos que existem na pasta. O leitor é escolhido pelo comando; com um nome de script (`npm run lint`) todos escutam. Cores são ignoradas.
- **A lista:** agrupada por arquivo, com ✗ (erro) ou ⚠ (aviso), a linha e a verificação de origem ("typecheck", "lint"). Guarda até **500** problemas por verificação, com a nota "e mais N que não aparecem aqui". Uma verificação que falhou mas cuja saída o app não entendeu aparece inteira, abaixo da lista, como no diálogo.
- **Clicar** num problema abre o arquivo no editor do painel, na linha, e sublinha as linhas com problema como o editor faz com os próprios erros (passe o mouse para ler a mensagem).
- **Mandar ao agente:** o botão **➤** de um problema (aparece ao passar o mouse) ou **Mandar N marcados** abrem o diálogo de envio do prompt de fábrica **Corrigir problemas**, só com os problemas escolhidos (uma linha cada: `arquivo:linha:coluna erro [verificação]: mensagem`). Quem apagou esse prompt de Preferências recebe o texto de fábrica do mesmo jeito.
- **Do agente voltando a trabalhar:** a lista fica esmaecida, com o aviso de que é da última rodada, e muda quando a próxima termina. Enquanto uma rodada está em andamento, a lista anterior continua à vista.
- **Rodar verificações** na própria aba roda todas na hora. Sem verificações configuradas, a aba diz isso.

As verificações ficam guardadas **por pasta**: toda sessão naquela pasta usa as mesmas, e elas voltam ao reabrir o app. O resultado da última rodada não volta. Elas **não vão** no arquivo de exportação das preferências: são comandos que o app roda sozinho, e importar um arquivo não deve trazê-los.

### Prompts guardados

Pedidos que você repete ("revise o diff", "escreva os testes de {arquivo}") ficam guardados em **Preferências → Prompts**, com nome, texto e, se quiser, um atalho. O app vem com cinco de fábrica (revisar o diff, escrever testes, atualizar o README, revisar o turno e corrigir problemas); **Restaurar os de fábrica** os traz de volta no idioma atual.

Para enviar:

- **Paleta:** `Ctrl+Shift+P` → "Prompt: Escrever testes". Abre o diálogo de envio para a sessão à vista.
- **Atalho do prompt**, definido na mesma aba.
- **Painel de mudanças:** com um trecho selecionado no editor, clique com o botão direito → **Mandar ao agente com o prompt…** (ou o botão de mesmo nome no topo do arquivo). O prompt já sabe qual é o arquivo e o trecho.
- **Várias sessões:** na barra lateral, `Ctrl+clique` marca outras sessões além da que está à vista; **Enviar prompt** manda a todas as marcadas.

No diálogo você escolhe o prompt, responde às perguntas dele, pode mexer no texto só para esse envio e marca as sessões de destino. A **prévia** mostra como o texto chega na primeira sessão, com as variáveis preenchidas:

| Variável | Vira |
|---|---|
| `{sessao}` | O nome da sessão |
| `{pasta}` | A pasta da sessão |
| `{branch}` | A branch atual da pasta (vazio fora de um repositório) |
| `{arquivo}` | O arquivo aberto no painel de mudanças |
| `{selecao}` | O trecho selecionado no editor do painel (até 20 mil caracteres; o resto é cortado, com aviso) |
| `{problemas}` | Os problemas escolhidos na aba Problemas, um por linha (vazio fora dela) |
| `{revisao}` | Os comentários da aba Revisão, numerados, com `arquivo:linha`, o trecho e o texto (vazio fora do botão **Enviar ao agente** da aba) |
| `{?pergunta}` | Um campo que o diálogo pede na hora de enviar |

Uma variável que o app não conhece fica como está escrita. Cada sessão recebe o texto com as variáveis dela.

Como o texto chega:

- **Sem Enter, de fábrica.** O texto fica no prompt do agente para você conferir e enviar. A preferência **Enviar com Enter** (e a caixa no diálogo, só para aquele envio) aperta o Enter por você.
- **Numa linha só**, com **⏎** onde havia quebra de linha, como em "Mandar o erro ao agente" (ver acima).
- **Agente ocupado:** se ele está trabalhando, ou pedindo uma permissão, o texto **espera o fim do turno**. A sessão mostra "1 envio(s) esperando o turno", com **Cancelar**. **Enviar agora mesmo assim**, no diálogo, não espera. Com vários textos esperando, sai um turno de cada vez.

Os prompts são só texto e **vão no arquivo de exportação** das preferências.

### Fila de prompts

Para um trabalho em passos ("implemente", depois "escreva os testes", depois "atualize o README"), ponha os passos na **fila** da sessão e saia da frente do computador: o app manda o próximo quando o agente termina o turno anterior.

- **Pôr na fila:** no diálogo de envio de prompt (paleta, atalho do prompt, "Mandar ao agente"), o botão **Pôr na fila** fica ao lado de **Enviar**. Com várias sessões marcadas, o item entra na fila de cada uma. Se o agente está livre, o primeiro item vai na hora.
- **Condição de cada item:** **Quando o turno terminar** (de fábrica) ou **Quando as verificações passarem**. Neste caso, ao fim do turno o app roda todas as [verificações](#verificações-ao-fim-do-turno) da pasta e só manda o item se todas passarem.
- **Com Enter.** Os itens da fila vão com Enter, mesmo com **Enviar com Enter** desligado: sem ele, a fila só andaria com o seu Enter. O diálogo avisa isso.
- **Na sessão:** o botão **Fila (3)** no topo abre a lista: arrastar (ou ↑ ↓) para mudar a ordem, **Editar**, **Apagar**, trocar a condição, **Pausar**, **Retomar** e **Enviar o próximo** (manda o primeiro agora, sem esperar a condição). Na barra lateral, **⏵ 2** diz que dois itens esperam; **⏸ 2**, que a fila está pausada.
- **A fila só anda com "Terminou".** Quando o agente pede permissão ou faz uma pergunta, a resposta é sua: a fila espera e volta a andar no próximo "Terminou". O "aguardando você" de quando o agente fica parado também não a move.
- **Verificação que falhou:** a fila para e uma faixa no topo da sessão oferece **Mandar o erro ao agente** (cola o que falhou no prompt dele; a fila volta a andar no fim do turno seguinte, e as verificações rodam de novo), **Pular o item** e **Retomar** (roda as verificações outra vez).
- **Sessão sem sinal do agente** (estado estimado, bolinha tracejada): a fila não anda sozinha; use **Enviar o próximo**.
- **Até 20 itens** por fila. As variáveis (`{branch}`, `{sessao}`…) são preenchidas na hora do envio, não na hora de pôr na fila.
- **Fechar o app guarda a fila.** Ao reabrir, ela volta **pausada**; **Retomar** quando quiser. A fila de uma sessão fechada é apagada com ela. Se o agente sai, a fila pausa.
### Terminal auxiliar

Para rodar algo na pasta da sessão sem sair do app e sem atrapalhar o agente (subir o servidor, olhar um log, `git log`), abra o **terminal auxiliar**: `Ctrl+Shift+"` (a tecla `'` com `Shift`), **⋯ → Terminal** no topo da sessão ou "Terminal auxiliar: abrir um shell…" na paleta.

- É o **seu shell**, na pasta da sessão, como o seu terminal o abre: PowerShell com o seu perfil no Windows, `$SHELL` no Linux.
- Fica **embaixo** do terminal do agente, com uma divisória que se arrasta. Em **Preferências → Layout** ele pode ir para a **direita**.
- O que você digita nele **não chega ao agente** nem muda o estado da sessão. Ele tem rótulo e cor de borda próprios, e o terminal que está com o teclado fica marcado. `Ctrl+Shift+T` volta ao terminal do agente.
- **Fecha** pelo **×** do cabeçalho, pelo mesmo atalho ou botão, ou com `exit`. Fechar o auxiliar encerra o shell e tudo o que ele estiver rodando. Ele também fecha junto com a sessão, ao trocar a pasta da sessão e ao fechar o app; ao reabrir, volta fechado. Parar o agente não fecha o auxiliar.
- É **um por sessão**. Ao trocar de sessão, cada uma mostra o seu, com o que estava na tela.

### Layout

Em **Preferências → Layout** você escolhe onde fica cada parte da janela. As escolhas são independentes e combinam entre si, e uma miniatura mostra o resultado antes de fechar:

| Parte | Onde pode ficar |
|---|---|
| **Sessões** | À esquerda, à direita, em cima ou embaixo. Em cima e embaixo a lista corre de lado, e as setas `←` / `→` andam por ela |
| **Painel de mudanças e arquivos** | Por cima do terminal (o padrão) ou ao lado dele: à esquerda, à direita, em cima ou embaixo. Ao lado, o terminal continua à vista e usável |
| **Lista de arquivos do painel** | À esquerda, à direita, em cima ou embaixo do texto do arquivo |
| **Terminal auxiliar** | Embaixo do terminal do agente (o padrão) ou à direita dele |

A mudança vale na hora e fica guardada. **Restaurar padrão** volta ao arranjo de fábrica.

### Idioma

Em **Preferências → Geral → Idioma** você escolhe a língua da interface: **Português (Brasil)**, que é a de fábrica, **English** ou **Español**. A troca vale na hora, sem reabrir o app, e fica guardada. Ela alcança tudo o que o app escreve: telas, dicas, paleta de comandos, mensagens de erro, as notificações do sistema, as perguntas ao fechar e os avisos que o app deixa no terminal (`[O agente saiu (código 1).]`). O que o próprio agente escreve no terminal não é traduzido, e os avisos que já estavam na tela continuam na língua em que foram escritos.

Este README descreve o app em português; em inglês, os nomes dos botões e menus são os equivalentes.

### Temas do código

Em **Preferências → Editor**:

- **Com o app escuro** e **Com o app claro**: o tema de cores do código em cada tema do app, com uma prévia ao lado. Vêm 33 temas do VS Code (Dark+, Light+, Monokai, One Dark Pro, Dracula, GitHub, Solarized, Nord, Tokyo Night, Catppuccin e outros). O padrão, **Aurelium escuro/claro**, usa as cores do Dark+/Light+ com o fundo do app.
- **Forçar linguagem para arquivos**: deixe vazio se o realce já estiver correto. Para sobrescrever a detecção, use uma associação por linha, `padrão = linguagem` (`*.mdc = markdown`, `conf/nginx/*.conf = nginx`).

Na paleta de comandos, **Tema do código: …** troca o tema do modo atual do app.

### Exportar e importar as configurações

Em **Preferências → Importar e exportar**, **Exportar…** grava em um arquivo `.json`, onde você escolher, tudo o que está nas preferências: idioma, avisos, terminal, pasta inicial, pastas favoritas, comandos dos agentes, prompts guardados, temas do código, linguagem por arquivo, layout e atalhos. **Importar…** lê um arquivo desses e aplica na hora, substituindo as preferências atuais; o que o arquivo não disser volta ao padrão.

As sessões e as verificações de cada pasta não vão no arquivo. Caminhos de pasta (a inicial e as favoritas) vão como estão: em outra máquina, podem não existir. Os comandos dos agentes também vão, e passam a rodar nas sessões depois de importados: só importe um arquivo de origem conhecida, e confira **Preferências → Agentes** depois. Os prompts de um arquivo importado são só texto: nada é enviado sem você abrir o diálogo, ver o texto e clicar em **Enviar**.

### Atalhos

Os menus **⋯** mostram o atalho de cada item entre parênteses.

| Atalho | Ação |
|---|---|
| `Ctrl+Shift+N` | Nova sessão |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Próxima sessão / sessão anterior (também `Ctrl+PageDown` / `Ctrl+PageUp`) |
| `Ctrl+1` … `Ctrl+9` | Ir para a sessão N (fixo) |
| `Ctrl+0` | Ir para a lista de sessões |
| `Ctrl+Shift+T` | Ir para o terminal |
| `Ctrl+Shift+G` | Abrir ou fechar o painel de mudanças |
| `Ctrl+Shift+E` | Abrir ou fechar todos os arquivos da pasta |
| `Ctrl+Shift+H` | Mostrar ou esconder arquivos ocultos |
| `Ctrl+Shift+"` | Terminal auxiliar: abre; se já está aberto, leva o teclado para ele; se já está nele, fecha (a tecla `'` com `Shift`) |
| `Ctrl+Shift+M` | Enviar um prompt às sessões marcadas, ou à atual |
| `Alt+Y` / `Alt+N` | Permitir / negar o pedido de permissão da sessão atual (sem pedido aberto, a tecla vai para o terminal) |
| `Ctrl+Shift+P` | Paleta de comandos |
| `Ctrl+P` | Abrir arquivo pelo nome (com o foco fora do terminal, ou em qualquer lugar com a preferência) |
| `Ctrl+Shift+O` | Abrir ou fechar o painel geral |
| `Ctrl+Shift+B` | Abrir ou fechar o quadro de tarefas |
| `Ctrl+Shift+U` | Abrir ou fechar os pull requests |
| `Ctrl+Shift+K` | Abrir ou fechar os comandos em segundo plano |
| `Ctrl+Shift+Y` | Abrir ou fechar os gastos de tokens |
| `Ctrl+Shift+J` | Linha do tempo da sessão |
| `Ctrl+Shift+Q` | Fila de prompts da sessão |
| `Ctrl+Shift+D` | Revisor da sessão |
| `Ctrl+Shift+X` | Verificações da sessão |
| `Ctrl+Shift+A` | Novo grupo de sessões |
| `Ctrl+,` | Preferências |
| sem atalho de fábrica | Próxima sessão aguardando você; fechar a sessão atual |
| `Ctrl+clique` | Num caminho (`arquivo:linha`) ou endereço, no terminal e na saída das verificações: abre o arquivo na linha, ou o navegador (fixo) |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copiar / colar no terminal. No Windows, `Ctrl+C` com texto selecionado e `Ctrl+V` também |

Uma colagem direta no terminal é entregue inteira ao Claude Code ou Codex: o Aurelium não aplica um limite próprio de tamanho. Em colagens grandes, mostra por alguns segundos uma indicação compacta com a quantidade de linhas e caracteres. Quando o Claude Code mostra “pasted lines”, é só a forma dele de resumir visualmente uma colagem com muitas linhas; não indica que o texto foi cortado. Isso é diferente do diálogo e da fila de prompts, que têm limites próprios porque guardam texto e podem enviá-lo a várias sessões.

Esses são os atalhos de fábrica. Em **Preferências → Atalhos** cada ação pode ter os seus: clique em **+**, pressione as teclas e pronto; o **×** ao lado de um atalho o remove, e **Restaurar padrões** desfaz tudo. Uma ação aceita até quatro atalhos. Se a combinação já era de outra ação, ela muda de dono. Para não atrapalhar o que você digita no terminal, um atalho precisa de `Ctrl`, `Alt` ou de uma tecla de função, e não pode ser um dos que o terminal, o editor e o painel usam (`Ctrl+C`, `Ctrl+V`, `Ctrl+S`, `F2`, `F6`, `F12`, `Ctrl+Espaço`).

#### Sem mouse

Tudo o que o app faz tem caminho pelo teclado.

- **Barra lateral** (`Ctrl+0`): as setas passam pelas sessões e pelos cabeçalhos dos grupos; `Esc` volta ao terminal.
  - Sessão focada: `Enter` abre, `F2` renomeia, `Delete` fecha, `Alt+↑` / `Alt+↓` reordena (e, na borda de um grupo, leva a sessão para fora dele ou para o vizinho), `Ctrl+Espaço` marca ou desmarca para enviar um prompt a várias (como o `Ctrl+clique`).
  - Cabeçalho de grupo focado: `Enter` recolhe ou abre, `F2` renomeia, `Alt+↑` / `Alt+↓` muda o grupo de lugar, `Delete` desfaz o grupo (as sessões ficam). `Tab` chega aos botões do cabeçalho (nova sessão no grupo, editar).
- **Painel de mudanças** (`Ctrl+Shift+G`): na lista, `↑` / `↓` escolhe o arquivo, `Espaço` marca ou desmarca para o commit, `Delete` descarta as mudanças do arquivo (com a pergunta de sempre), `Enter` leva ao editor e `Ctrl+Enter` à mensagem do commit, onde `Ctrl+Enter` faz o commit. `F6` / `Shift+F6` passam entre a lista, o editor e a mensagem do commit. `Esc` fecha o painel.
- **Terminal auxiliar**: o mesmo `Ctrl+Shift+"` abre, vai para ele e fecha; `Ctrl+Shift+T` volta ao terminal do agente. Na paleta, "Terminal auxiliar: aumentar" e "diminuir" mudam o tamanho; com a divisória focada, as setas também.
- **Painel geral** (`Ctrl+Shift+O`): as setas andam pelos cartões, `Enter` abre a sessão, `Esc` volta ao terminal. `Tab` chega ao filtro, ao "Ordenar por atenção" e aos botões ✓/✕ de um pedido de permissão.
- **Paleta** (`Ctrl+Shift+P`): grupos (novo, editar, mover a sessão), prompts, temas do código e tudo o que tem atalho.

Também dá para arrastar sessões e grupos com o mouse.

Cada prompt guardado pode ter o seu atalho, em **Preferências → Prompts**, com as mesmas regras.

### Controlar pela linha de comando e por MCP

Com o app aberto, o comando `aurelium` abre sessões, manda prompts e espera por elas. Ele serve a um script seu ou a um agente que quer delegar parte do trabalho a outra sessão. O app instala o comando ao abrir:

- Windows: `%USERPROFILE%\.agent-controller\bin\aurelium.cmd`
- Linux: `~/.agent-controller/bin/aurelium`

Ponha essa pasta no `PATH` para chamar só `aurelium`.

```sh
aurelium list                                   # id, nome, estado, agente e pasta de cada sessão
aurelium new ~/projetos/api --name API --prompt "rode os testes e corrija o que falhar"
aurelium send API "agora atualize o README"     # vai quando o agente terminar o turno
aurelium wait API --timeout 900                 # espera o turno acabar (código 2 se o tempo esgotar)
aurelium read API --lines 40                    # as últimas linhas do terminal
```

- A sessão é o id ou o nome. `--json` mostra a resposta inteira, para scripts.
- `aurelium mcp` oferece os mesmos comandos como servidor MCP. No Claude Code, registre com `claude mcp add aurelium -- ~/.agent-controller/bin/aurelium mcp`, ou com o caminho do `aurelium.cmd` no Windows. No Codex, use `[mcp_servers.aurelium]` com `command` igual a esse caminho e `args = ["mcp"]`.
- Só o seu usuário fala com o app. A cada abertura, ele cria um token novo e o grava num arquivo que só você lê ([ADR 0034](adr/0034-controle-pela-linha-de-comando.md)).
- Com o app fechado, o comando avisa e sai com o código 1.

## Codex: o passo de confiança dos hooks

O app avisa do Codex por três caminhos: o título da janela do Codex (trabalhando, pedindo permissão, parado), o aviso de fim de turno e, opcionalmente, **hooks**.

O Codex só executa hooks que você marcou como confiáveis. Por isso, na primeira sessão do Codex aberta pelo app, ele mostra esta tela:

```
Hooks need review
  2 hooks are new or changed.

› 1. Review hooks
  2. Trust all and continue
  3. Continue without trusting (hooks won't run)
```

- **2. Trust all and continue** liga a confirmação por hook. A confiança fica gravada pelo próprio Codex (em `~/.codex/config.toml`) e a tela não volta nas próximas sessões.
- **3. Continue without trusting** funciona do mesmo jeito para o que importa: "trabalhando", "aguardando você" e "terminou" continuam chegando pelo título da janela e pelo aviso de fim de turno. O app mostra uma faixa lembrando que a confirmação por hook está desligada.
- **1. Review hooks** mostra os dois hooks: os dois chamam o `agentctl`, o script do app que repassa o aviso para a sessão certa. Ele fica em `~/.agent-controller/bin`.

O app nunca abre o Codex pulando essa checagem. Se uma atualização mudar o local do `agentctl`, o Codex pede a confiança de novo.

O Claude Code não tem essa tela: os avisos funcionam sem você fazer nada. Os dois agentes, porém, perguntam se confiam na **pasta** quando ela é nova para eles; isso é do agente, não do app.

## Limitações do v1

- **Fechar o app encerra todos os agentes**, mesmo no meio de uma tarefa, a menos que você ligue [continuar com a janela fechada](#usar-pelo-celular). O app pede confirmação antes, listando as sessões que serão encerradas. Ao reabrir, as sessões voltam com nome, pasta e agente, paradas, e cada uma inicia quando você a abre, retomando a conversa dela ([Retomar a conversa](#retomar-a-conversa)). Encerrar os agentes leva alguns segundos, com a janela já fechada; se você abrir o app nesse meio-tempo, ele abre assim que o anterior terminar de sair.
- **O painel de mudanças faz pouco no git, de propósito.** Marca para o commit, faz commit e descarta um arquivo por vez. Não há push, pull, branch, merge, stash, `--amend`, stage de trechos nem "descartar tudo"; para isso, use o git ou peça ao agente. É mais seguro editar e operar com o agente parado. Fora do painel, o app só cria e remove as [cópias isoladas](#cópia-isolada-git-worktree) e a branch nova de cada uma, e guarda os [checkpoints](#linha-do-tempo-e-checkpoints) em refs próprias; nunca faz push nem apaga uma branch.
- **O painel de mudanças exige git**, instalado e com a pasta da sessão dentro de um repositório. Sem isso, ele explica o que falta.
- **"Aguardando você" não é infalível.** Ver "Possivelmente aguardando" acima.
- **Só Claude Code e Codex.** Sem outras IAs, SSH ou macOS. Um shell comum só existe como o [terminal auxiliar](#terminal-auxiliar) de uma sessão: um por sessão, sem abas nem divisão livre da tela. O comando de uma sessão pode ser trocado, mas o agente por trás dele tem que ser um dos dois.
- **O comando de uma sessão não é editável depois de criada.** Para trocar, crie outra sessão (ou mude o comando do agente nas preferências, se a sessão não tiver um só dela).
- **O comando da sessão fica em um arquivo de texto.** O app guarda nome, pasta, agente e comando de cada sessão em `sessions.json`, na pasta de dados do app. Ele não guarda o histórico do terminal nem variáveis de ambiente.

O porquê de cada uma está em [`DECISOES-E-RISCOS.md`](DECISOES-E-RISCOS.md) e nas [ADRs](adr/README.md).

## Consumo de memória

Medido com `npm run measure`, somando todos os processos do app (não os agentes dentro dele):

| Windows 10, app empacotado | Working set |
|---|---|
| App vazio | 255 MB |
| 1 sessão | 298 MB |
| 10 sessões | 396 MB |
| 10 sessões e o painel de mudanças aberto | 426 MB |

Para caber na meta de 450 MB, o app faz o trabalho de vídeo dentro do processo principal. Se uma abertura não terminar bem (um driver de vídeo com defeito, por exemplo), a seguinte entra sozinha em **modo seguro**, sem aceleração: tudo continua funcionando, com cerca de 55 MB a mais. Para forçar o modo seguro, abra o app com a variável `AGENT_CONTROLLER_GPU=safe`.

Só o terminal da sessão à vista recebe o que o agente escreve. As outras sessões continuam trabalhando, e ao voltar para uma delas a tela já aparece em dia, rolada até o fim: a posição de rolagem e a seleção de texto de quando você saiu não voltam.

Os números, o que pesa e a comparação com a meta estão na [ADR 0009](adr/0009-meta-de-consumo-de-recursos.md).

## Desenvolvimento

Requer Node 22.12 ou mais novo. No Linux, também `build-essential` e `python3`, porque o node-pty é compilado na instalação.

```bash
npm ci
npm run dev          # abre o app com recarga automática
npm run lint
npm run typecheck
npm test             # testes do core (sem interface)
npm run build && npm run test:e2e    # testes de fumaça da interface, com um shell no lugar do agente
npm run dist         # gera o instalador do sistema em que você está
```

| Comando | O que faz |
|---|---|
| `npm run test:core:docker` | Roda os testes do core em Linux, dentro do Docker |
| `npm run test:smoke` | Roteiros com os **agentes reais** (fim de turno, permissão, cancelamento). Usa a sua conta e consome créditos; fica fora do CI. O resultado é gravado em `tools/agent-probe/results/`, por agente, versão e sistema |
| `npm run test:smoke:app` | Um turno de cada agente real **dentro do app** |
| `npm run measure` | Mede a memória do app com 0, 1, 5 e 10 sessões. `-- --profile real` usa agentes reais ociosos |

Variáveis dos testes de fumaça: `SMOKE_PROFILES=claude-code,codex`, `SMOKE_CWD=<pasta já confiada pelos agentes>` (sem ela, é usada uma pasta temporária e a confiança gravada é desfeita no fim) e `SMOKE_TRUST_HOOKS=1` (escolhe "Trust all" no Codex; a configuração do Codex é restaurada no fim).

### Estrutura

```
src/
  core/      Node puro, sem Electron: PTY, sessões, perfis de agente, sinais, git, persistência
  main/      processo principal do Electron: janela, notificações, IPC
  preload/   a única API exposta à interface
  renderer/  React: barra lateral, terminal, painel de mudanças
  shared/    tipos, contrato de IPC e textos da interface em cada idioma (i18n/)
resources/agentctl/   script chamado pelos hooks dos agentes
tests/       core (Vitest), e2e (Playwright), smoke (agentes reais)
tools/       sondagem dos agentes, medição de memória
```

Três regras, cobradas pelo lint: `src/core` não importa Electron; a interface não acessa Node; cada agente é um perfil (dados) mais um adaptador, e nada fora de `src/core/agents` sabe qual agente está rodando.

### Linux pelo WSL2

Clone o repositório **dentro do sistema de arquivos do WSL** (por exemplo em `~/src/agent-controller`), não em `/mnt/c` ou `/mnt/g`: nas pastas do Windows os eventos de arquivo não chegam de forma confiável e a instalação fica muito lenta.

```bash
sudo apt update && sudo apt install -y build-essential python3 git \
  libgtk-3-0 libnss3 libasound2t64 libgbm1 libxss1 libnotify4
# Node 22: https://github.com/nvm-sh/nvm
git clone https://github.com/HenriqueAurelio/agent-controller ~/src/agent-controller
cd ~/src/agent-controller && npm ci && npm run dev
```

O script `tools/wsl-setup.sh` faz essa preparação de uma vez, incluindo o Claude Code e o Codex: `sudo bash tools/wsl-setup.sh system` e depois `bash tools/wsl-setup.sh user`. O login nos dois agentes fica com você (`claude` e `codex`, uma vez cada).

A janela abre pelo WSLg. Notificações do sistema e foco de janela não são confiáveis no WSLg: esses dois pontos são validados em uma máquina Linux de verdade (tarefa 6.3).

## Licença

MIT. Ver [`LICENSE`](LICENSE).
