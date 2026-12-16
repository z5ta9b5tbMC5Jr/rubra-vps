# Usage

[Português](../pt-BR/como-usar.md) · [Back to start](../../README.en.md)

## Add a VPS

Click **Adicionar VPS** (Add VPS) or press `Ctrl+N`.

| Field | What to enter |
|---|---|
| Nome (Name) | What you will call the machine in your requests, such as "Production" |
| IP ou domínio (IP or domain) | The address your provider sent |
| Porta (Port) | `22`, unless your provider says otherwise |
| Usuário (User) | Usually `root`. Some providers use `ubuntu`, `debian` or `admin` |
| Senha (Password) | That user's password |

If your provider gave you a key file (`.pem` or `id_ed25519`), click **Meu provedor usa arquivo de chave** (My provider uses a key file). The file is used only for the first connection and is not stored. Keys protected by a passphrase are not accepted.

Without a password or a file, Rubra tries the SSH agent and the default keys in your `.ssh` folder.

When you click **Conectar e salvar** (Connect and save), Rubra:

1. signs in to the VPS with what you entered;
2. creates a dedicated Ed25519 key and adds its public part to `~/.ssh/authorized_keys`;
3. opens a second connection, using only the key, to confirm that it works;
4. encrypts and saves the record.

If any step fails, nothing is saved in Rubra.

![Automatic setup steps](../images/setup.png)

## Choose the permission

| Permission | What the assistant can do |
|---|---|
| **Sem acesso** (No access) | Nothing. The machine is not listed for it |
| **Consultas** (Queries) | See availability, load, memory and disk |
| **Total** (Full) | Run any command, use `sudo` and upload files |

You can change the permission on the machine's card. It applies from the next call. Commands already running are not interrupted.

## Connect the assistants

When it opens, the installed app looks for Codex, Claude Code and Claude Desktop and registers itself in the ones it finds. See the result under **Assistentes** (Assistants). After the first registration, close and reopen the assistant.

Example requests:

- "Deploy this project to my production VPS."
- "How much memory and disk do I have left on the Staging VPS?"
- "Set up Nginx with HTTPS for my domain on the VPS."

## Watch the metrics

Metrics are updated every 2 seconds while the window is open. Rubra keeps a single SSH connection per machine and closes it when you minimize or close the app. If the connection drops, it retries on its own. **CPU** is the usage of all cores since the previous reading. The bars change color at 75% and at 90%.

## Edit or remove

Use the pencil on the card. If you change the address, port or user, Rubra discards the saved password and sets up the new access.

**Remover** (Remove) deletes the record and tries to delete the key installed on the VPS. If the VPS is offline, the app tells you to remove the `rubra-vps` line from `~/.ssh/authorized_keys` later.

## Uninstall

Before uninstalling, remove the machines in Rubra so that their keys are deleted from the servers. Then delete the `rubra-vps` entry from each assistant's MCP configuration:

```sh
codex mcp remove rubra-vps
claude mcp remove --scope user rubra-vps
```

For Claude Desktop, edit `claude_desktop_config.json` and remove `rubra-vps` from `mcpServers`.

---

Rubra VPS, by Bypass-dev. MIT License.
