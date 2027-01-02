# Usage

[Português](../pt-BR/como-usar.md) · [Back to start](../../README.en.md)

## Add a VPS

Click **Add VPS** or press `Ctrl+N`.

| Field | What to enter |
|---|---|
| Name | What you will call the machine in your requests, such as "Production" |
| IP or domain | The address your provider sent |
| Port | `22`, unless your provider says otherwise |
| User | Usually `root`. Some providers use `ubuntu`, `debian` or `admin` |
| Password | That user's password |

If your provider gave you a key file (`.pem` or `id_ed25519`), click **My provider uses a key file**. The file is used only for the first connection and is not stored. Keys protected by a passphrase are not accepted.

Without a password or a file, Rubra tries the SSH agent and the default keys in your `.ssh` folder.

When you click **Connect and save**, Rubra:

1. signs in to the VPS with what you entered;
2. creates a dedicated Ed25519 key and adds its public part to `~/.ssh/authorized_keys`;
3. opens a second connection, using only the key, to confirm that it works;
4. encrypts and saves the record.

If any step fails, nothing is saved in Rubra.

![Automatic setup steps](../images/setup-en.png)

## Choose the permission

| Permission | What the assistant can do |
|---|---|
| **No access** | Nothing. The machine is not listed for it |
| **Read** | See availability, load, memory and disk |
| **Approve** | Query freely. Each command or upload waits for your approval |
| **Full** | Run any command, use `sudo` and upload files, without asking |

You can change the permission on the machine's card. It applies from the next call. Commands already running are not interrupted.

## Approve requests

With the **Approve** permission, Rubra shows the exact command, or the upload paths, and waits for you to choose:

- **Approve:** runs only this request.
- **Approve for 15 min:** runs this one and the next requests for the same machine without asking. The card shows until when, and **End** goes back to asking.
- **Deny:** nothing runs, and the assistant is told.

![Approval request](../images/approval-en.png)

Rubra must be open, but it can be minimized: it notifies you through Windows when a request arrives. An unanswered request expires after 10 minutes. If you take a while to approve, the command runs when the assistant resumes the request.

The dangerous command warning only recognizes the most common cases. Its absence does not mean that the command is safe.

## Check the history

The **History** page lists the commands, file changes and uploads requested by any assistant, and also the commands you run on several machines, with the machine, time and result. Click a row to see the whole command. Queries and command output are not stored.

Rubra keeps the 1,000 most recent records and shows the last 200. **Clear history** deletes all of them.

### Undo an AI change

Assistants have the `editar_arquivo` tool to change text files, such as the Nginx configuration, a `docker-compose.yml` or a `.env`. Before writing, Rubra keeps the previous version on your computer, encrypted along with the history. On the change's row, **Undo change** puts the file back; a file the AI created is deleted.

- Rubra only undoes if the file is still as the AI left it. If someone changed it afterwards, it warns you and leaves it alone.
- Only text files up to 1 MB get a copy. For others, the tool refuses and the AI has to use a command.
- Changes made through `executar_comando`, such as a `sed`, have no copy. The tool's description tells the AI to prefer `editar_arquivo` for configuration.
- Undoing restores the file but does not reload the service. Restart it on the machine page afterwards.

## Connect the assistants

When it opens, the installed app looks for Codex, Claude Code, Claude Desktop, Cursor, VS Code, Gemini CLI and OpenCode and registers itself in the ones it finds. See the result under **Assistants**. After the first registration, close and reopen the assistant.

In **VS Code**, the registration applies to GitHub Copilot, both in the editor and in the CLI, and needs a recent version of the editor. **Gemini CLI** only loads MCP servers in trusted folders. Some assistants ask you to confirm the `rubra-vps` server the first time.

Example requests:

- "Deploy this project to my production VPS."
- "How much memory and disk do I have left on the Staging VPS?"
- "Set up Nginx with HTTPS for my domain on the VPS."

## Watch the metrics

Metrics are updated every 2 seconds while the window is open. Rubra keeps a single SSH connection per machine and closes it when you minimize or close the app. If the connection drops, it retries on its own. **CPU** is the usage of all cores since the previous reading. The bars change color at 75% and at 90%.

## See what runs on the machine

Click the card to open the machine page. Lists refresh every 5 seconds, and sites every minute.

| Tab | What it shows |
|---|---|
| **Containers** | Docker containers, grouped by Compose project |
| **Services** | systemd services you installed and well-known ones, such as Nginx and PostgreSQL. System services stay hidden until you ask for them |
| **PM2** | Each PM2 app, with state, memory, restarts and number of instances. Appears only when the machine runs PM2, for any user |
| **Sites** | Addresses configured in Nginx, Apache, Caddy and Traefik, with their destinations |
| **Ports** | Open ports, split between those that accept outside connections and those that only work on the machine itself |

For containers, services and PM2 apps, the buttons on the right open live **logs** and **restart** the item, or start it if it is stopped. Rubra asks for confirmation first. System services have no restart button.

The **Sites** tab lists what is configured and does not test whether the site responds. Unusual configurations may not appear.

If the user is not `root`, Rubra uses `sudo` with the saved password. Without it, some items may be missing.

![Machine page with the containers of each project](../images/machine-en.png)

## Manage files

The **Files** tab of the machine page opens the user's folder. Click a folder to enter it and use the path at the top to go back.

- **Edit:** click a text file of up to 1 MB to open the editor. `Ctrl+S` saves. Rubra first writes a temporary copy and only then replaces the contents, keeping the file's owner and permissions.
- **Upload:** **Upload files** and the folder icon with an arrow open the Windows dialog to choose what to send to the open folder.
- **Download:** files arrive as they are. Folders arrive packed as `.tar.gz`.
- **Create, rename and delete:** with the icons on each row. Deleting asks for confirmation, and folders at the system root, such as `/etc` and `/usr`, cannot be deleted.

With the password saved in the machine settings, Rubra uses `sudo` and you can also change system files, such as Nginx's. What you create inside another user's folder belongs to that folder's owner.

## Run a command on several machines

With two or more machines added, **Run on several**, at the top of the **Machines** page, opens a screen to run the same command on all of them at once.

1. Select the machines. All of them start selected.
2. Type the command. **Update packages (apt)** fills in the Debian and Ubuntu update: `apt-get update && apt-get -y upgrade`.
3. Keep **Run as root (sudo)** checked for administrator commands. Rubra uses the saved password; without one, it works only with passwordless `sudo`.
4. Click **Run on N machine(s)** and confirm.

Rubra runs up to 4 machines at the same time, and each one has up to 10 minutes. Each machine's result appears below, with the command output; the ones that failed open expanded. You can leave the screen: the command goes on, and the results stay there until the next run.

The command is not interactive. Use options such as `-y` for commands that ask for confirmation. Each run goes into the **History**, as requested by you.

## Get alerts

While Rubra is open, even minimized, it checks each machine every minute and shows a Windows notification when:

- the disk passes 90%;
- free memory stays below 10% for three minutes in a row;
- the machine does not respond for two minutes or refuses Rubra's key;
- a container that was running stops;
- a systemd service fails.

Whatever was already wrong when Rubra opened does not trigger an alert, only what changes afterwards. Active alerts appear on the card and on the machine page and go away when the problem ends. The bell in the bottom corner of the sidebar turns alerts on and off.

## Protect SSH

The **Security** tab shows the dedicated key Rubra uses and whether the VPS accepts password logins. With password login on, anyone on the internet can try to guess the password.

**Turn off password login** writes the file `/etc/ssh/sshd_config.d/00-rubra.conf`, tests the configuration with `sshd -t` and reloads SSH. Rubra then opens a new connection with its key. If it fails, the change is undone right away. **Turn password login back on** deletes the file.

Afterwards, only authorized keys can sign in. If you lose this computer or reinstall Rubra without the key, sign in through your provider's web console and delete the `00-rubra.conf` file. The option needs `sudo`, so save the user's password in the machine settings.

## Use the terminal

The terminal icon on the card, or the **Terminal** tab on the machine page, opens an SSH session without asking for a password.

- `Ctrl+C` copies when text is selected. With no selection, it interrupts the command.
- `Ctrl+V` pastes.
- The session stays open while you visit other Rubra pages and ends when you type `exit` or close the app.

What you do in the terminal, in files and on the machine page is not added to History, which is only for assistants.

## Update Rubra

The installed app looks for new versions when it opens and every 6 hours. When the download finishes, **Update now** appears in the sidebar. When you click it, Rubra closes, updates and opens again. Assistants already open stay connected, on the previous version; close and reopen each one when you want the new one. If an assistant is still using the install folder's files (registered by a version before 0.9.1), Rubra warns that it will lose the connection and asks you to confirm with **Update anyway**.

Going from version 0.4.0 to 0.5.0 still requires a manual install.

## Change the language

Use **English** or **Português** at the bottom of the sidebar. The first time, Rubra follows the Windows language.

## Edit or remove

Use the pencil on the card. If you change the address, port or user, Rubra discards the saved password and sets up the new access.

**Remove** deletes the record and tries to delete the key installed on the VPS. If the VPS is offline, the app tells you to remove the `rubra-vps` line from `~/.ssh/authorized_keys` later.

## Uninstall

Before uninstalling, remove the machines in Rubra so that their keys are deleted from the servers. Then delete the `rubra-vps` entry from each assistant's MCP configuration:

```sh
codex mcp remove rubra-vps
claude mcp remove --scope user rubra-vps
```

For Claude Desktop, edit `claude_desktop_config.json` and remove `rubra-vps` from `mcpServers`. Do the same in these files, if you use the assistants:

| Assistant | File |
|---|---|
| Cursor | `%USERPROFILE%\.cursor\mcp.json` |
| VS Code and Copilot CLI | `%USERPROFILE%\.copilot\mcp-config.json` |
| Gemini CLI | `%USERPROFILE%\.gemini\settings.json` |
| OpenCode | `%USERPROFILE%\.config\opencode\opencode.json`, under `mcp.servers` |

---

Rubra VPS, by Bypass-dev. MIT License.
