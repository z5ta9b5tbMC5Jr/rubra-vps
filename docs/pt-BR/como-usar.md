# Como usar

[English](../en/usage.md) · [Voltar ao início](../../README.md)

## Cadastrar uma VPS

Clique em **Adicionar VPS** ou use `Ctrl+N`.

| Campo | O que informar |
|---|---|
| Nome | Como você vai chamar a máquina nos pedidos, por exemplo "Produção" |
| IP ou domínio | O endereço enviado pelo provedor |
| Porta | `22`, a menos que o provedor informe outra |
| Usuário | Em geral `root`. Alguns provedores usam `ubuntu`, `debian` ou `admin` |
| Senha | A senha desse usuário |

Se o provedor entregou um arquivo de chave (`.pem` ou `id_ed25519`), clique em **Meu provedor usa arquivo de chave**. O arquivo é usado só na primeira conexão e não fica salvo. Chaves protegidas por frase secreta não são aceitas.

Sem senha e sem arquivo, o Rubra tenta o agente SSH e as chaves padrão da pasta `.ssh`.

Ao clicar em **Conectar e salvar**, o Rubra:

1. entra na VPS com o que você informou;
2. cria uma chave Ed25519 exclusiva e adiciona a parte pública a `~/.ssh/authorized_keys`;
3. abre uma segunda conexão, só com a chave, para confirmar que ela funciona;
4. cifra e salva o cadastro.

Se alguma etapa falhar, nada é salvo no Rubra.

![Etapas da configuração automática](../images/setup.png)

## Escolher a permissão

| Permissão | O que o assistente pode fazer |
|---|---|
| **Sem acesso** | Nada. A máquina não aparece para ele |
| **Consultas** | Ver disponibilidade, carga, memória e disco |
| **Aprovar** | Consultar livremente. Cada comando ou envio espera a sua aprovação |
| **Total** | Executar qualquer comando, usar `sudo` e enviar arquivos, sem perguntar |

A permissão pode ser trocada no cartão da máquina e vale a partir da próxima chamada. Comandos já iniciados não são interrompidos.

## Aprovar pedidos

Com a permissão **Aprovar**, o Rubra mostra o comando exato, ou os caminhos do envio, e espera você escolher:

- **Aprovar:** executa só esse pedido.
- **Aprovar por 15 min:** executa esse e os próximos pedidos da mesma máquina, sem perguntar. O cartão mostra até quando, e **Encerrar** volta a pedir aprovação.
- **Recusar:** nada é executado, e o assistente é avisado.

![Pedido de aprovação](../images/approval.png)

O Rubra precisa estar aberto, mas pode ficar minimizado: ele avisa pelo Windows quando chega um pedido. Um pedido sem resposta expira em 10 minutos. Se você demorar para aprovar, o comando roda quando o assistente retomar o pedido.

O aviso de comando perigoso reconhece só os casos mais comuns. A falta dele não significa que o comando é seguro.

## Consultar o histórico

A página **Histórico** lista os comandos, arquivos alterados e envios pedidos por qualquer assistente, e também os comandos que você roda em várias máquinas, com máquina, horário e resultado. Clique em uma linha para ver o comando inteiro. As consultas e a saída dos comandos não são guardadas.

O Rubra mantém os 1.000 registros mais recentes e mostra os últimos 200. **Limpar histórico** apaga todos.

### Desfazer uma alteração da IA

Os assistentes têm a ferramenta `editar_arquivo` para mudar arquivos de texto, como a configuração do Nginx, um `docker-compose.yml` ou um `.env`. Antes de gravar, o Rubra guarda a versão anterior no seu computador, cifrada junto do histórico. Na linha da alteração, **Desfazer alteração** volta o arquivo ao que era; um arquivo que a IA criou é apagado.

- O Rubra só desfaz se o arquivo ainda estiver como a IA deixou. Se alguém mudou depois, ele avisa e não mexe.
- Só arquivos de texto de até 1 MB têm cópia. Para os outros, a ferramenta recusa e a IA precisa usar um comando.
- Mudanças feitas por `executar_comando`, como um `sed`, não têm cópia. A descrição da ferramenta orienta a IA a preferir `editar_arquivo` para configurações.
- Desfazer volta o arquivo, mas não recarrega o serviço. Depois, reinicie-o na página da máquina.

## Conectar os assistentes

Ao abrir, o aplicativo instalado procura Codex, Claude Code, Claude Desktop, Cursor, VS Code, Gemini CLI e OpenCode e se registra nos que encontrar. Veja o resultado em **Assistentes**. Depois do primeiro registro, feche e abra o assistente.

No **VS Code**, o registro vale para o GitHub Copilot, tanto no editor quanto na CLI, e requer uma versão recente do editor. O **Gemini CLI** só carrega servidores MCP em pastas marcadas como confiáveis. Alguns assistentes pedem para confirmar o servidor `rubra-vps` no primeiro uso.

Exemplos de pedidos:

- "Faça o deploy deste projeto na minha VPS de produção."
- "Quanto de memória e disco ainda tenho na VPS Homologação?"
- "Configure o Nginx com HTTPS para o meu domínio na VPS."

## Acompanhar as métricas

As métricas são atualizadas a cada 2 segundos enquanto a janela está aberta. O Rubra mantém uma única conexão SSH por máquina e a encerra quando você minimiza ou fecha o app. Se a conexão cair, ele tenta de novo sozinho. **CPU** é o uso de todos os núcleos desde a leitura anterior. As barras mudam de cor a partir de 75% e de 90%.

## Ver o que roda na máquina

Clique no cartão para abrir a página da máquina. As listas são atualizadas a cada 5 segundos, e os sites, a cada minuto.

| Aba | O que mostra |
|---|---|
| **Contêineres** | Contêineres do Docker, agrupados por projeto do Compose |
| **Serviços** | Serviços do systemd instalados por você e os mais conhecidos, como Nginx e PostgreSQL. Os do sistema ficam ocultos até você pedir |
| **PM2** | Cada app do PM2, com estado, memória, reinícios e número de instâncias. Aparece só quando a máquina tem o PM2 rodando, de qualquer usuário |
| **Sites** | Endereços configurados no Nginx, Apache, Caddy e Traefik, com o destino de cada um |
| **Portas** | Portas abertas, separadas entre as que aceitam conexões de fora e as que só funcionam na própria máquina |

Em contêineres, serviços e apps do PM2, os botões à direita abrem os **logs**, em tempo real, e **reiniciam** o item ou iniciam o que está parado. O Rubra pede confirmação antes. Serviços do sistema não têm o botão de reiniciar.

A aba **Sites** lista o que está configurado e não testa se o site responde. Configurações incomuns podem não aparecer.

Se o usuário não for `root`, o Rubra usa o `sudo` com a senha salva. Sem ela, alguns itens podem faltar.

![Página da máquina com os contêineres de cada projeto](../images/machine.png)

## Gerenciar arquivos

A aba **Arquivos** da página da máquina abre a pasta do usuário. Clique numa pasta para entrar e use o caminho no topo para voltar.

- **Editar:** clique num arquivo de texto de até 1 MB para abrir o editor. `Ctrl+S` salva. O Rubra grava primeiro uma cópia temporária e só depois troca o conteúdo, mantendo o dono e as permissões do arquivo.
- **Enviar:** **Enviar arquivos** e o ícone de pasta com seta abrem a janela do Windows para escolher o que mandar para a pasta aberta.
- **Baixar:** arquivos chegam como estão. Pastas chegam compactadas em `.tar.gz`.
- **Criar, renomear e apagar:** pelos ícones de cada linha. Apagar pede confirmação, e as pastas da raiz do sistema, como `/etc` e `/usr`, não podem ser apagadas.

Com a senha salva no cadastro, o Rubra usa o `sudo` e você pode alterar também arquivos de sistema, como os do Nginx. O que você cria dentro da pasta de outro usuário fica com o dono dessa pasta.

## Executar um comando em várias máquinas

Com duas ou mais máquinas cadastradas, **Comando em várias**, no alto da página **Máquinas**, abre uma tela para rodar o mesmo comando em todas de uma vez.

1. Marque as máquinas. Todas começam marcadas.
2. Digite o comando. **Atualizar pacotes (apt)** preenche a atualização do Debian e do Ubuntu: `apt-get update && apt-get -y upgrade`.
3. Deixe **Executar como root (sudo)** marcado para comandos de administrador. O Rubra usa a senha salva; sem ela, só funciona com `sudo` sem senha.
4. Clique em **Executar em N máquina(s)** e confirme.

O Rubra roda até 4 máquinas ao mesmo tempo, e cada uma tem até 10 minutos. O resultado de cada máquina aparece abaixo, com a saída do comando; as que falharam já abrem expandidas. Você pode sair da tela: o comando continua, e os resultados ficam lá até a próxima execução.

O comando não é interativo. Use opções como `-y` em comandos que pedem confirmação. Cada execução entra no **Histórico**, como pedida por você.

## Receber alertas

Enquanto o Rubra estiver aberto, mesmo minimizado, ele confere cada máquina a cada minuto e avisa com uma notificação do Windows quando:

- o disco passa de 90%;
- a memória livre fica abaixo de 10% por três minutos seguidos;
- a máquina fica sem responder por dois minutos ou recusa a chave do Rubra;
- um contêiner que estava rodando para;
- um serviço do systemd falha.

O que já estava com problema quando o Rubra abriu não gera aviso, só o que muda depois. Os alertas ativos aparecem no cartão e na página da máquina e somem quando o problema acaba. O sino no canto inferior da barra lateral liga e desliga os alertas.

## Proteger o SSH

A aba **Segurança** mostra a chave exclusiva que o Rubra usa e se a VPS aceita login por senha. Com o login por senha ligado, qualquer pessoa na internet pode tentar adivinhar a senha.

**Desativar login por senha** grava o arquivo `/etc/ssh/sshd_config.d/00-rubra.conf`, testa a configuração com `sshd -t` e recarrega o SSH. Em seguida o Rubra abre uma conexão nova com a chave dele. Se ela falhar, a mudança é desfeita na hora. **Reativar login por senha** apaga o arquivo.

Depois disso, só entra quem tem uma chave autorizada. Se você perder este computador ou reinstalar o Rubra sem a chave, entre pelo console web do provedor e apague o arquivo `00-rubra.conf`. A opção precisa do `sudo`, então salve a senha do usuário no cadastro.

## Usar o terminal

O ícone de terminal no cartão, ou a aba **Terminal** na página da máquina, abre uma sessão SSH sem pedir senha.

- `Ctrl+C` copia quando há texto selecionado. Sem seleção, interrompe o comando.
- `Ctrl+V` cola.
- A sessão continua aberta enquanto você visita outras páginas do Rubra e termina quando você digita `exit` ou fecha o app.

O que você faz no terminal, nos arquivos e na página da máquina não entra no Histórico, que é só dos assistentes.

## Atualizar o Rubra

O aplicativo instalado procura novas versões ao abrir e a cada 6 horas. Quando o download termina, aparece **Atualizar agora** na barra lateral. Ao clicar, o Rubra fecha, atualiza e abre de novo. Os assistentes já abertos continuam conectados, com a versão anterior; feche e abra cada um quando quiser usar a nova. Se algum assistente ainda estiver usando os arquivos da instalação (registrado por uma versão anterior à 0.9.1), o Rubra avisa que ele vai perder a conexão e pede confirmação em **Atualizar mesmo assim**.

Da versão 0.4.0 para a 0.5.0, a instalação ainda é manual.

## Trocar o idioma

Use **English** ou **Português** na parte de baixo da barra lateral. Na primeira vez, o Rubra segue o idioma do Windows.

## Editar ou remover

Use o lápis no cartão. Ao trocar endereço, porta ou usuário, o Rubra descarta a senha salva e configura o novo acesso.

**Remover** apaga o cadastro e tenta apagar a chave instalada na VPS. Se a VPS estiver fora do ar, o app avisa para você remover depois a linha `rubra-vps` de `~/.ssh/authorized_keys`.

## Desinstalar

Antes de desinstalar, remova as máquinas no Rubra para apagar as chaves das VPS. Depois, apague a entrada `rubra-vps` da configuração MCP de cada assistente:

```sh
codex mcp remove rubra-vps
claude mcp remove --scope user rubra-vps
```

No Claude Desktop, edite `claude_desktop_config.json` e remova `rubra-vps` de `mcpServers`. Faça o mesmo nestes arquivos, se usar os assistentes:

| Assistente | Arquivo |
|---|---|
| Cursor | `%USERPROFILE%\.cursor\mcp.json` |
| VS Code e Copilot CLI | `%USERPROFILE%\.copilot\mcp-config.json` |
| Gemini CLI | `%USERPROFILE%\.gemini\settings.json` |
| OpenCode | `%USERPROFILE%\.config\opencode\opencode.json`, em `mcp.servers` |

---

Rubra VPS, por Bypass-dev. Licença MIT.
