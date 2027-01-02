# MCP tools

[Português](../pt-BR/ferramentas-mcp.md) · [Back to start](../../README.en.md)

The `rubra-vps` server uses standard input and output. The assistant starts it when needed, even if the Rubra window is closed.

| Tool | Minimum permission | Changes the VPS |
|---|---|---|
| `listar_vps` (list) | Read | No |
| `consultar_vps` (query) | Read | No |
| `executar_comando` (run command) | Approve | Yes |
| `editar_arquivo` (edit file) | Approve | Yes |
| `enviar_arquivos` (upload files) | Approve | Yes |
| `continuar_pedido` (continue request) | Approve | Yes |

## `listar_vps`

No parameters. Returns the `id`, `name`, `usuario` (user) and `acesso` (access: `read`, `ask` or `full`) of the authorized machines. The address is not included.

## `consultar_vps`

| Parameter | Type | Description |
|---|---|---|
| `id` | string | ID returned by `listar_vps` |
| `consulta` | string | `availability`, `disk` or `resources` |

`resources` returns load, uptime, CPUs, memory, swap and disk. It requires Linux with `/proc`. Memory and disk are given in KiB.

## `executar_comando`

| Parameter | Type | Description |
|---|---|---|
| `id` | string | Machine ID |
| `comando` | string | Shell command |
| `sudo` | boolean | Runs as root. Default: `false` |
| `tempo_limite` | integer | Time limit, 1 to 600 seconds. Default: 50 |

Returns `exit_code`, `stdout` and `stderr`.

- Each call opens a new session without an interactive terminal. A `cd` does not carry over to the next call.
- Each output keeps its first 8 KiB and last 24 KiB. The text shows where something was omitted.
- When the time limit is reached, the response contains `timed_out`, and the command **may keep running** on the VPS. Use `nohup` or `systemd` for long tasks.
- With `sudo`, Rubra uses the saved password. Without one, it works only if the user has passwordless `sudo`.

## `editar_arquivo`

| Parameter | Type | Description |
|---|---|---|
| `id` | string | Machine ID |
| `caminho` | string | Absolute path of the file on the VPS |
| `conteudo` | string | Full content of the file |

- Creates the file or replaces its whole content, as root when possible. An existing file keeps its owner and permissions.
- Before writing, Rubra keeps the previous version. The user can undo it from the history.
- Only accepts text files up to 1 MB, including what is already at the path.
- With the **Approve** permission, the user sees the path and the content before approving.

## `enviar_arquivos`

| Parameter | Type | Description |
|---|---|---|
| `id` | string | Machine ID |
| `origem` | string | Absolute local path of a file or folder |
| `destino` | string | Absolute path on the VPS |
| `ignorar` | array | Patterns to skip in folders. Default: `node_modules` and `.git` |
| `tempo_limite` | integer | Time limit, 1 to 600 seconds. Default: 300 |

- For a folder, its **contents** go into `destino`, which is created if missing. The VPS needs `tar`.
- Files with the same name are overwritten. Other files are not deleted.
- Setting `ignorar` replaces the default patterns.
- Files such as `.env` **are uploaded** unless listed in `ignorar`.
- The limit is 1 GiB per upload, measured after compression for folders.

## `continuar_pedido`

| Parameter | Type | Description |
|---|---|---|
| `pedido` | string | Value of the `pedido` field from an earlier response |

Only needed for machines with the **Approve** permission (`ask`). There, `executar_comando`, `editar_arquivo` and `enviar_arquivos` wait up to 45 seconds for the user's answer. If the user approves quickly, the result comes back in the same call. Otherwise, the response has `pedido`, `orientacao` (guidance) and a `status`:

- `aguardando_aprovacao`: the user has not answered yet. Call `continuar_pedido` to keep waiting.
- `aprovado`: approved. Call `continuar_pedido` to run it.

An approved request runs only once, with the text the user saw, and only during a call from the assistant. It expires 10 minutes after it is created. If Rubra is closed, the call returns an error and nothing is recorded.

## Manual registration

The app registers itself. For another MCP client, use the command below, adjusting the installation folder and the user:

```json
{
  "mcpServers": {
    "rubra-vps": {
      "command": "<installation>\\resources\\ruby-runtime\\bin\\ruby.exe",
      "args": ["<installation>\\resources\\rubra-backend\\backend.rb", "mcp", "<application data>"]
    }
  }
}
```

`<application data>` is the folder that contains `profiles.sqlite3`, inside `%APPDATA%`.

---

Rubra VPS, by Bypass-dev. MIT License.
