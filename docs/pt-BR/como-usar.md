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

A página **Histórico** lista os comandos e envios pedidos por qualquer assistente, com máquina, horário e resultado. Clique em uma linha para ver o comando inteiro. As consultas e a saída dos comandos não são guardadas.

O Rubra mantém os 1.000 registros mais recentes e mostra os últimos 200. **Limpar histórico** apaga todos.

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
| **Sites** | Endereços configurados no Nginx, Apache, Caddy e Traefik, com o destino de cada um |
| **Portas** | Portas abertas, separadas entre as que aceitam conexões de fora e as que só funcionam na própria máquina |

Em contêineres e serviços, os botões à direita abrem os **logs**, em tempo real, e **reiniciam** o item ou iniciam o que está parado. O Rubra pede confirmação antes. Serviços do sistema não têm o botão de reiniciar.

A aba **Sites** lista o que está configurado e não testa se o site responde. Configurações incomuns podem não aparecer.

Se o usuário não for `root`, o Rubra usa o `sudo` com a senha salva. Sem ela, alguns itens podem faltar.

![Página da máquina com os contêineres de cada projeto](../images/machine.png)

## Usar o terminal

O ícone de terminal no cartão, ou a aba **Terminal** na página da máquina, abre uma sessão SSH sem pedir senha.

- `Ctrl+C` copia quando há texto selecionado. Sem seleção, interrompe o comando.
- `Ctrl+V` cola.
- A sessão continua aberta enquanto você visita outras páginas do Rubra e termina quando você digita `exit` ou fecha o app.

O que você faz no terminal e na página da máquina não entra no Histórico, que é só dos assistentes.

## Atualizar o Rubra

O aplicativo instalado procura novas versões ao abrir e a cada 6 horas. Quando o download termina, aparece **Atualizar agora** na barra lateral. Ao clicar, o Rubra fecha, atualiza e abre de novo. Depois, feche e abra os assistentes, para que eles usem a nova versão.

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
