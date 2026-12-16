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
| **Total** | Executar qualquer comando, usar `sudo` e enviar arquivos |

A permissão pode ser trocada no cartão da máquina e vale a partir da próxima chamada. Comandos já iniciados não são interrompidos.

## Conectar os assistentes

Ao abrir, o aplicativo instalado procura Codex, Claude Code e Claude Desktop e se registra nos que encontrar. Veja o resultado em **Assistentes**. Depois do primeiro registro, feche e abra o assistente.

Exemplos de pedidos:

- "Faça o deploy deste projeto na minha VPS de produção."
- "Quanto de memória e disco ainda tenho na VPS Homologação?"
- "Configure o Nginx com HTTPS para o meu domínio na VPS."

## Acompanhar as métricas

As métricas são atualizadas a cada 2 segundos enquanto a janela está aberta. O Rubra mantém uma única conexão SSH por máquina e a encerra quando você minimiza ou fecha o app. Se a conexão cair, ele tenta de novo sozinho. **CPU** é o uso de todos os núcleos desde a leitura anterior. As barras mudam de cor a partir de 75% e de 90%.

## Editar ou remover

Use o lápis no cartão. Ao trocar endereço, porta ou usuário, o Rubra descarta a senha salva e configura o novo acesso.

**Remover** apaga o cadastro e tenta apagar a chave instalada na VPS. Se a VPS estiver fora do ar, o app avisa para você remover depois a linha `rubra-vps` de `~/.ssh/authorized_keys`.

## Desinstalar

Antes de desinstalar, remova as máquinas no Rubra para apagar as chaves das VPS. Depois, apague a entrada `rubra-vps` da configuração MCP de cada assistente:

```sh
codex mcp remove rubra-vps
claude mcp remove --scope user rubra-vps
```

No Claude Desktop, edite `claude_desktop_config.json` e remova `rubra-vps` de `mcpServers`.

---

Rubra VPS, por Bypass-dev. Licença MIT.
