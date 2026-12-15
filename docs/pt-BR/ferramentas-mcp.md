# Ferramentas MCP

[English](../en/mcp-tools.md) · [Voltar ao início](../../README.md)

O servidor `rubra-vps` usa a entrada e a saída padrão. O assistente o inicia quando precisa, mesmo com a janela do Rubra fechada.

| Ferramenta | Permissão mínima | Altera a VPS |
|---|---|---|
| `listar_vps` | Consultas | Não |
| `consultar_vps` | Consultas | Não |
| `executar_comando` | Total | Sim |
| `enviar_arquivos` | Total | Sim |

## `listar_vps`

Sem parâmetros. Retorna `id`, `name`, `usuario` e `acesso` (`read` ou `full`) das máquinas autorizadas. O endereço não é informado.

## `consultar_vps`

| Parâmetro | Tipo | Descrição |
|---|---|---|
| `id` | texto | ID retornado por `listar_vps` |
| `consulta` | texto | `availability`, `disk` ou `resources` |

`resources` retorna carga, tempo no ar, CPUs, memória, swap e disco. Requer Linux com `/proc`. Memória e disco são informados em KiB.

## `executar_comando`

| Parâmetro | Tipo | Descrição |
|---|---|---|
| `id` | texto | ID da máquina |
| `comando` | texto | Comando de shell |
| `sudo` | booleano | Executa como root. Padrão: `false` |
| `tempo_limite` | inteiro | De 1 a 600 segundos. Padrão: 50 |

Retorna `exit_code`, `stdout` e `stderr`.

- Cada chamada abre uma sessão nova, sem terminal interativo. Um `cd` não vale para a chamada seguinte.
- Cada saída guarda os primeiros 8 KiB e os últimos 24 KiB. O trecho omitido é indicado no texto.
- Ao atingir o tempo limite, a resposta traz `timed_out`, e o comando **pode continuar** em execução na VPS. Para tarefas longas, use `nohup` ou `systemd`.
- Com `sudo`, o Rubra usa a senha salva. Sem senha salva, só funciona se o usuário tiver `sudo` sem senha.

## `enviar_arquivos`

| Parâmetro | Tipo | Descrição |
|---|---|---|
| `id` | texto | ID da máquina |
| `origem` | texto | Caminho local absoluto de um arquivo ou pasta |
| `destino` | texto | Caminho absoluto na VPS |
| `ignorar` | lista | Padrões ignorados em pastas. Padrão: `node_modules` e `.git` |
| `tempo_limite` | inteiro | De 1 a 600 segundos. Padrão: 300 |

- Para uma pasta, o **conteúdo** dela vai para dentro de `destino`, que é criado se não existir. A VPS precisa ter `tar`.
- Arquivos de mesmo nome são sobrescritos. Os demais não são apagados.
- Ao definir `ignorar`, os padrões iniciais deixam de valer.
- Arquivos como `.env` **são enviados**, a menos que estejam em `ignorar`.
- O limite é de 1 GiB por envio, já compactado no caso de pastas.

## Registro manual

O app faz o registro sozinho. Para outro cliente MCP, use o comando abaixo, ajustando a pasta de instalação e o usuário:

```json
{
  "mcpServers": {
    "rubra-vps": {
      "command": "<instalação>\\resources\\ruby-runtime\\bin\\ruby.exe",
      "args": ["<instalação>\\resources\\rubra-backend\\backend.rb", "mcp", "<dados do aplicativo>"]
    }
  }
}
```

`<dados do aplicativo>` é a pasta que contém `profiles.sqlite3`, dentro de `%APPDATA%`.

---

Rubra VPS, por Bypass-dev. Licença MIT.
